// Choosing what to plan in a slot of the menu: a list to search, by name or by ingredient, with
// the recipes meant for that meal of the day first. Or free text, for what is not a recipe.
import { PenLine, Search, X } from 'lucide-react'
import { useState } from 'react'

import type { Recipe } from '../../api/client'
import { Button, IconButton } from '../../ui/Button'
import { Sheet } from '../../ui/Sheet'
import { recipeEmoji } from './emoji'
import { FoodEmoji } from './FoodEmoji'
import { recipesToPlan, type Found } from './recipes'
import { SLOT_LABELS, type Slot } from './slots'

type Props = {
  open: boolean
  slot: Slot
  recipes: readonly Recipe[]
  onPick: (recipe: Recipe) => void
  /** Free text instead of a recipe: what was typed in the search, if anything. */
  onFreeText: (text: string) => void
  onClose: () => void
}

export function RecipePicker({ open, ...props }: Props) {
  return (
    <Sheet open={open} onClose={props.onClose} title="Elegir receta" tall>
      <Picker {...props} />
    </Sheet>
  )
}

function Picker({ slot, recipes, onPick, onFreeText, onClose }: Omit<Props, 'open'>) {
  const [text, setText] = useState('')
  const typed = text.trim()
  const { suited, others } = recipesToPlan(recipes, slot, typed)
  const none = suited.length === 0 && others.length === 0

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      {/* The field and the way out stay at the top while the list scrolls under them. */}
      <div className="sticky top-0 z-10 -mx-5 -mt-3 flex items-center gap-1 bg-surface px-5 pt-3 pb-1 sm:-mx-6 sm:px-6">
        <div className="relative min-w-0 flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-ink-faint"
            aria-hidden
          />
          <input
            type="search"
            aria-label="Buscar receta"
            placeholder="Nombre o ingrediente…"
            enterKeyHint="search"
            autoComplete="off"
            maxLength={160}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              // The search is inside the meal's form: Enter only puts the keyboard away.
              if (event.key === 'Enter') {
                event.preventDefault()
                event.currentTarget.blur()
              }
            }}
            className="w-full rounded-xl border border-line bg-surface py-2.5 pr-3 pl-10 text-base text-ink placeholder:text-ink-faint focus:border-accent"
          />
        </div>
        <IconButton label="Cerrar" onClick={onClose} className="-mr-2">
          <X className="size-5" aria-hidden />
        </IconButton>
      </div>

      {/* Always there, so that what it comes to say is read out when it changes. */}
      <output className={none ? 'block text-ink-soft' : 'sr-only'}>
        {none &&
          (recipes.length === 0
            ? 'Todavía no tienes recetas. Puedes escribir lo que comes.'
            : 'Ninguna receta coincide con lo que buscas.')}
      </output>
      <Group
        title={`Recetas de ${SLOT_LABELS[slot].toLowerCase()}`}
        found={suited}
        onPick={onPick}
      />
      <Group
        title={suited.length > 0 ? 'Otras recetas' : 'Recetas'}
        found={others}
        onPick={onPick}
      />
      <Button
        variant="outline"
        className="w-full min-w-0 justify-start"
        onClick={() => onFreeText(typed)}
      >
        <PenLine className="size-5 shrink-0" aria-hidden />
        <span className="min-w-0 truncate">
          {typed === '' ? 'Escribir otra cosa' : `Usar «${typed}» tal cual`}
        </span>
      </Button>
    </div>
  )
}

function Group({
  title,
  found,
  onPick,
}: {
  title: string
  found: Found[]
  onPick: (recipe: Recipe) => void
}) {
  if (found.length === 0) return null
  return (
    <section aria-label={title} className="grid gap-1">
      <h3 className="text-sm font-medium text-ink-soft">{title}</h3>
      <ul className="-mx-2">
        {found.map(({ recipe, ingredient }) => (
          <li key={recipe.id}>
            <button
              type="button"
              onClick={() => onPick(recipe)}
              className="flex min-h-12 w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left hover:bg-accent-soft"
            >
              <FoodEmoji
                emoji={recipeEmoji(recipe)}
                className="size-10 rounded-xl bg-accent-soft text-2xl"
              />
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{recipe.name}</span>
                {/* Found by what it is made of, not by its name: say which, or it puzzles. */}
                {ingredient && (
                  <span className="block text-sm font-medium text-accent">
                    Lleva {ingredient.toLowerCase()}
                  </span>
                )}
              </span>
              {recipe.minutes != null && (
                <span className="text-sm whitespace-nowrap text-ink-soft">
                  {recipe.minutes} min
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
