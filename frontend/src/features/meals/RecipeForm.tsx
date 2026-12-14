import { useState, type FormEvent } from 'react'

import { $api, type Recipe } from '../../api/client'
import { Button } from '../../ui/Button'
import { DeleteButton } from '../../ui/DeleteButton'
import { FormActions, TextAreaField, TextField } from '../../ui/Field'
import { emojiForName, isOneEmoji } from './emoji'
import { IngredientRows } from './IngredientRows'
import { ingredientDraft, readIngredients } from './recipes'
import { SLOT_LABELS, SLOTS, type Slot } from './slots'

type Props = {
  /** The recipe to edit; omit to write a new one. */
  recipe?: Recipe
  onDone: () => void
}

export function RecipeForm({ recipe, onDone }: Props) {
  const [name, setName] = useState(recipe?.name ?? '')
  // Empty means "pick it from the name": nobody has to choose one.
  const [emoji, setEmoji] = useState(recipe?.emoji ?? '')
  const emojiProblem = emoji.trim() !== '' && !isOneEmoji(emoji.trim())
  const [types, setTypes] = useState<readonly Slot[]>(recipe?.meal_types ?? [])
  const [minutes, setMinutes] = useState(String(recipe?.minutes ?? ''))
  const [ingredients, setIngredients] = useState(() => {
    const stored = recipe?.ingredients ?? []
    // A new recipe starts with one empty row, ready to type in.
    return stored.length > 0
      ? stored.map((ingredient, index) => ingredientDraft(index, ingredient))
      : [ingredientDraft(0)]
  })
  // What stretches it starts empty: most recipes need none.
  const [stretch, setStretch] = useState(() =>
    (recipe?.stretch ?? []).map((item, index) => ingredientDraft(index, item)),
  )
  const [steps, setSteps] = useState(recipe?.steps ?? '')
  const [notes, setNotes] = useState(recipe?.notes ?? '')
  // Problems in the ingredient rows show once the person has tried to save.
  const [checked, setChecked] = useState(false)
  const create = $api.useMutation('post', '/api/recipes')
  const update = $api.useMutation('put', '/api/recipes/{recipe_id}')
  const remove = $api.useMutation('delete', '/api/recipes/{recipe_id}')
  const busy = create.isPending || update.isPending || remove.isPending

  function submit(event: FormEvent) {
    event.preventDefault()
    const read = readIngredients(ingredients)
    const readStretch = readIngredients(stretch)
    if (read === null || readStretch === null || emojiProblem) {
      setChecked(true)
      return
    }
    const body = {
      name: name.trim(),
      emoji: emoji.trim(),
      meal_types: SLOTS.filter((slot) => types.includes(slot)),
      minutes: minutes ? Number(minutes) : null,
      steps,
      notes,
      ingredients: read,
      stretch: readStretch,
    }
    if (recipe) {
      update.mutate({ params: { path: { recipe_id: recipe.id } }, body }, { onSuccess: onDone })
    } else create.mutate({ body }, { onSuccess: onDone })
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <TextField
        label="Nombre"
        required
        maxLength={160}
        // oxlint-disable-next-line jsx-a11y/no-autofocus -- the sheet opens to type this
        autoFocus={!recipe}
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <div className="grid gap-1.5">
        <div className="max-w-36">
          <TextField
            label="Emoji"
            hint="opcional"
            maxLength={16}
            autoComplete="off"
            aria-invalid={checked && emojiProblem}
            // What the name would draw, faint: a hint of what "empty" gives, not a value.
            placeholder={emojiForName(name)}
            className="placeholder:opacity-40"
            value={emoji}
            onChange={(event) => setEmoji(event.target.value)}
          />
        </div>
        {checked && emojiProblem ? (
          <p role="alert" className="text-sm text-danger">
            Escribe un solo emoji, o déjalo vacío.
          </p>
        ) : (
          <p className="text-sm text-ink-soft">Si lo dejas vacío, se elige solo por el nombre.</p>
        )}
      </div>
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium text-ink-soft">
          Para qué comida <span className="font-normal text-ink-faint">(opcional)</span>
        </legend>
        <div className="flex flex-wrap gap-2">
          {SLOTS.map((slot) => (
            <label key={slot} className="relative">
              {/* The checkbox lies, invisible, over its chip: the whole chip is the control. */}
              <input
                type="checkbox"
                checked={types.includes(slot)}
                onChange={(event) =>
                  setTypes(
                    event.target.checked ? [...types, slot] : types.filter((type) => type !== slot),
                  )
                }
                className="peer absolute inset-0 size-full cursor-pointer appearance-none rounded-full"
              />
              <span className="flex min-h-10 items-center rounded-full border border-line px-3.5 font-medium text-ink-soft transition-colors peer-checked:border-accent peer-checked:bg-accent peer-checked:text-on-accent">
                {SLOT_LABELS[slot]}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="max-w-36">
        <TextField
          label="Minutos"
          hint="opcional"
          type="number"
          inputMode="numeric"
          min={1}
          max={1440}
          step={1}
          value={minutes}
          onChange={(event) => setMinutes(event.target.value)}
        />
      </div>
      <IngredientRows rows={ingredients} onChange={setIngredients} showProblems={checked} />
      <TextAreaField
        label="Pasos"
        hint="un paso por línea"
        rows={5}
        maxLength={8000}
        value={steps}
        onChange={(event) => setSteps(event.target.value)}
      />
      <IngredientRows kind="stretch" rows={stretch} onChange={setStretch} showProblems={checked} />
      <TextAreaField
        label="Notas"
        hint="opcional"
        maxLength={4000}
        value={notes}
        onChange={(event) => setNotes(event.target.value)}
      />
      <FormActions>
        {recipe && (
          <DeleteButton
            disabled={busy}
            onDelete={() =>
              remove.mutate({ params: { path: { recipe_id: recipe.id } } }, { onSuccess: onDone })
            }
          />
        )}
        <Button type="submit" disabled={busy}>
          {recipe ? 'Guardar' : 'Añadir receta'}
        </Button>
      </FormActions>
    </form>
  )
}
