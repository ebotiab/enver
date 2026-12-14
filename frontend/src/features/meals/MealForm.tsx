import { useState, type FormEvent } from 'react'

import { $api, type Meal, type Recipe } from '../../api/client'
import { useProfile } from '../../app/session'
import { formatNumber, parseNumber } from '../../lib/money'
import { Button } from '../../ui/Button'
import { DeleteButton } from '../../ui/DeleteButton'
import { CheckField, FormActions, SelectField, TextAreaField, TextField } from '../../ui/Field'
import { LoadError, Loading } from '../../ui/Page'
import { quantityInput } from './amounts'
import { recipeEmoji } from './emoji'
import { recipesForSlot } from './recipes'
import { SLOT_LABELS, type Slot } from './slots'

/**
 * A recipe as the list offers it: its name and then its drawing, when it has one. The name comes
 * first so that typing a letter still jumps to the recipe; a native option is only text, so here,
 * and only here, the drawing is part of what is read out.
 */
function optionLabel(recipe: Recipe): string {
  const emoji = recipeEmoji(recipe)
  return emoji ? `${recipe.name} ${emoji}` : recipe.name
}

type Props = {
  day: string
  slot: Slot
  /** The meal planned there, to change it; omit to plan the slot. */
  meal?: Meal
  /** Opens the planned recipe to read it. */
  onShowRecipe?: () => void
  /** Opens cooking mode for the planned recipe. */
  onCook?: () => void
  /** Saved as just prepared (it was not before), with a recipe: offer to take from the pantry. */
  onPrepared?: (saved: Meal) => void
  onDone: () => void
}

export function MealForm({ day, slot, meal, onShowRecipe, onCook, onPrepared, onDone }: Props) {
  const recipes = $api.useQuery('get', '/api/recipes')
  // The chosen recipe's id as the select holds it; empty for free text.
  const [recipeId, setRecipeId] = useState(String(meal?.recipe_id ?? ''))
  const [title, setTitle] = useState(meal?.title ?? '')
  // A new meal is for one person: it starts with their serving, from Ajustes.
  const portion = useProfile().data?.portion_factor ?? 1
  const [servings, setServings] = useState(quantityInput(meal?.servings ?? portion))
  const [prepared, setPrepared] = useState(meal?.prepared ?? false)
  const [note, setNote] = useState(meal?.note ?? '')
  const [invalid, setInvalid] = useState(false)
  const save = $api.useMutation('put', '/api/meals/{day}/{slot}')
  const remove = $api.useMutation('delete', '/api/meals/{day}/{slot}')
  const busy = save.isPending || remove.isPending
  const path = { day, slot }

  if (recipes.isPending) return <Loading />
  if (recipes.isLoadingError) return <LoadError retry={() => void recipes.refetch()} />
  const { suited, others } = recipesForSlot(recipes.data, slot)

  function submit(event: FormEvent) {
    event.preventDefault()
    const amount = parseNumber(servings)
    // The API's limits: more than nothing, at most 50.
    if (amount === null || amount <= 0 || amount > 50) {
      setInvalid(true)
      return
    }
    const body = {
      recipe_id: recipeId ? Number(recipeId) : null,
      title: recipeId ? '' : title.trim(),
      servings: amount,
      note,
      prepared,
    }
    const justPrepared = prepared && !meal?.prepared && body.recipe_id !== null
    save.mutate(
      { params: { path }, body },
      { onSuccess: (saved) => (justPrepared && onPrepared ? onPrepared(saved) : onDone()) },
    )
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <SelectField
        label="Receta"
        // oxlint-disable-next-line jsx-a11y/no-autofocus -- the sheet opens to choose this
        autoFocus={!meal}
        value={recipeId}
        onChange={(event) => setRecipeId(event.target.value)}
      >
        {suited.length > 0 && (
          <optgroup label={`Recetas de ${SLOT_LABELS[slot].toLowerCase()}`}>
            {suited.map((recipe) => (
              <option key={recipe.id} value={recipe.id}>
                {optionLabel(recipe)}
              </option>
            ))}
          </optgroup>
        )}
        {others.length > 0 && (
          <optgroup label={suited.length > 0 ? 'Otras recetas' : 'Recetas'}>
            {others.map((recipe) => (
              <option key={recipe.id} value={recipe.id}>
                {optionLabel(recipe)}
              </option>
            ))}
          </optgroup>
        )}
        <option value="">Texto libre</option>
      </SelectField>
      {recipeId === '' && (
        <TextField
          label="Qué comes"
          required
          maxLength={160}
          placeholder="Cena fuera, sobras"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
        />
      )}
      {/* Only for the recipe that is planned: one just picked in the list is not saved yet. */}
      {(onShowRecipe || onCook) && recipeId === String(meal?.recipe_id) && (
        <div className="flex flex-wrap gap-2">
          {onShowRecipe && (
            <Button variant="outline" onClick={onShowRecipe}>
              Ver receta
            </Button>
          )}
          {onCook && (
            <Button variant="outline" onClick={onCook}>
              Cocinar
            </Button>
          )}
        </div>
      )}
      <div className="grid gap-1.5">
        <div className="max-w-36">
          <TextField
            label="Raciones"
            inputMode="decimal"
            required
            aria-invalid={invalid}
            value={servings}
            onChange={(event) => {
              setServings(event.target.value)
              setInvalid(false)
            }}
          />
        </div>
        {invalid && (
          <p role="alert" className="text-sm text-danger">
            Escribe un número mayor que cero, como 1 o 1,5.
          </p>
        )}
        {portion !== 1 && (
          <p className="text-sm text-ink-soft">
            Tu ración es {formatNumber(portion)} (en Ajustes). Para más personas o días,
            multiplícala.
          </p>
        )}
      </div>
      <CheckField
        label="Ya está preparado"
        hint="No añade nada a la lista de la compra."
        checked={prepared}
        onChange={(event) => setPrepared(event.target.checked)}
      />
      <TextAreaField
        label="Nota"
        hint="opcional"
        maxLength={1000}
        value={note}
        onChange={(event) => setNote(event.target.value)}
      />
      <FormActions>
        {meal && (
          <DeleteButton
            disabled={busy}
            onDelete={() => remove.mutate({ params: { path } }, { onSuccess: onDone })}
          />
        )}
        <Button type="submit" disabled={busy}>
          {meal ? 'Guardar' : 'Añadir al menú'}
        </Button>
      </FormActions>
    </form>
  )
}
