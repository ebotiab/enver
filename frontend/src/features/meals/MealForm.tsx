import { useEffect, useState, type FormEvent } from 'react'

import { $api, type Meal } from '../../api/client'
import { useProfile } from '../../app/session'
import { formatNumber, parseNumber } from '../../lib/money'
import { Button } from '../../ui/Button'
import { DeleteButton } from '../../ui/DeleteButton'
import { CheckField, FormActions, TextAreaField, TextField } from '../../ui/Field'
import { LoadError, Loading } from '../../ui/Page'
import { quantityInput } from './amounts'
import { recipeEmoji } from './emoji'
import { FoodEmoji } from './FoodEmoji'
import { RecipePicker } from './RecipePicker'
import type { Slot } from './slots'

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
  // A slot still empty opens choosing what goes in it; a planned meal, with what it has. Asked
  // for once the form is up, not as it mounts: the sheet that holds this form opens in the same
  // pass, and the list must open after it to be on top of it.
  const [picking, setPicking] = useState(false)
  useEffect(() => {
    if (!meal) setPicking(true)
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- only as the form opens
  }, [])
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
  const chosen = recipes.data.find((recipe) => String(recipe.id) === recipeId)
  // A recipe the list no longer has (archived) is still the meal's: by the name the meal carries.
  const chosenName =
    chosen?.name ?? (recipeId ? meal?.recipe_name || 'Receta archivada' : 'Texto libre')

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
      <div className="grid gap-1.5">
        <span className="text-sm font-medium text-ink-soft">Receta</span>
        <button
          type="button"
          aria-label={`Receta: ${chosenName}. Cambiar`}
          onClick={() => setPicking(true)}
          className="flex min-h-[2.875rem] w-full items-center gap-2.5 rounded-xl border border-line bg-surface px-3 py-2 text-left hover:border-ink-faint"
        >
          <FoodEmoji emoji={recipeId ? recipeEmoji(chosen ?? { name: chosenName }) : ''} />
          <span className="min-w-0 flex-1 font-medium">{chosenName}</span>
          <span className="text-sm font-medium text-accent">Cambiar</span>
        </button>
      </div>
      <RecipePicker
        open={picking}
        slot={slot}
        recipes={recipes.data}
        onPick={(recipe) => {
          setRecipeId(String(recipe.id))
          setPicking(false)
        }}
        onFreeText={(text) => {
          setRecipeId('')
          if (text) setTitle(text)
          setPicking(false)
        }}
        onClose={() => setPicking(false)}
      />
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
