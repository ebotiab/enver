// La ficha de una receta: to read it, not to change it. Its drawing, what it is for, the amounts
// for the servings chosen and two ways to see it (`RecipeBlocks.tsx`): at a glance, or whole, in
// blocks that fold away, so that a long recipe is never a wall of text. Nothing here is saved: the
// servings and the ticks live while the view is open. «Añadir al menú» (`AddToMenu.tsx`) is the
// one thing that writes, and it writes a meal, not the recipe.
import { CalendarPlus, Check, ChefHat, Clock, Minus, Pencil, Plus } from 'lucide-react'
import { useState } from 'react'

import type { Meal, Recipe } from '../../api/client'
import { cx } from '../../lib/cx'
import { Button, IconButton } from '../../ui/Button'
import { Chip } from '../../ui/Chip'
import { Sheet } from '../../ui/Sheet'
import { AddToMenu } from './AddToMenu'
import { CookingMode } from './CookingMode'
import { recipeEmoji } from './emoji'
import { FoodEmoji } from './FoodEmoji'
import { MAX_SERVINGS, MIN_SERVINGS, servingsLabel, stepServings } from './reading'
import { RecipeDetail, RecipeSummary } from './RecipeBlocks'
import { RecipeForm } from './RecipeForm'
import { stepsOf } from './recipes'
import { SLOT_LABELS, slotAccent, SLOTS } from './slots'

type Props = {
  recipe: Recipe
  /** The servings it opens with: the planned meal's, or the person's own. */
  servings: number
  /**
   * The planned meal it was opened from, if any: cooking then ends by offering to mark it (and
   * the `following` ones) as prepared. Without one, nothing is offered: no meal is being cooked.
   */
  meal?: Meal
  following?: Meal[]
  onPrepared?: (meals: Meal[]) => void
  /** Back to where it was opened from, when that is not just closing it. */
  onBack?: () => void
  onDone: () => void
}

export function RecipeView({
  recipe,
  servings: initial,
  meal,
  following,
  onPrepared,
  onBack,
  onDone,
}: Props) {
  const [servings, setServings] = useState(initial)
  // The ingredients already out on the counter, by their place in the list.
  const [out, setOut] = useState<ReadonlySet<number>>(new Set())
  // At a glance to start with; the whole recipe, with its blocks, is one tap away.
  const [detail, setDetail] = useState(false)
  const [cooking, setCooking] = useState(false)
  const [editing, setEditing] = useState(false)
  const [planning, setPlanning] = useState(false)
  // Where it was last added to the menu from here, to say so: the view stays open after it.
  const [planned, setPlanned] = useState<string | null>(null)
  const ingredients = recipe.ingredients ?? []
  const steps = stepsOf(recipe.steps ?? '')
  // With neither ingredients nor steps there is nothing to sum up: only what else it has.
  const onlyDetail = ingredients.length === 0 && steps.length === 0
  const showDetail = detail || onlyDetail
  const types = SLOTS.filter((slot) => (recipe.meal_types ?? []).includes(slot))

  function toggle(index: number) {
    setOut((current) => {
      const next = new Set(current)
      if (!next.delete(index)) next.add(index)
      return next
    })
  }

  return (
    <>
      {/* Hidden, not removed, while cooking: the servings and the ticks are still there after. */}
      <div hidden={cooking} className="grid gap-4">
        <header className="flex items-center gap-4">
          <FoodEmoji
            emoji={recipeEmoji(recipe)}
            className="size-20 rounded-3xl bg-accent-soft text-5xl"
          />
          <div className="grid min-w-0 justify-items-start gap-2">
            {(recipe.minutes != null || types.length > 0) && (
              <ul aria-label="Para qué es" className="flex flex-wrap gap-1.5">
                {recipe.minutes != null && (
                  <li>
                    <Chip icon={Clock}>{recipe.minutes} min</Chip>
                  </li>
                )}
                {types.map((slot) => (
                  // Each meal of the day in its colour, always with its name.
                  <li key={slot} style={slotAccent(slot)}>
                    <Chip tone="accent">{SLOT_LABELS[slot]}</Chip>
                  </li>
                ))}
              </ul>
            )}
            <Button variant="outline" onClick={() => setEditing(true)}>
              <Pencil className="size-4" aria-hidden />
              Editar
            </Button>
          </div>
        </header>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-paper p-2">
          <fieldset aria-label="Raciones" className="min-w-0 flex items-center gap-1">
            <IconButton
              label="Menos raciones"
              disabled={servings <= MIN_SERVINGS}
              onClick={() => setServings(stepServings(servings, -1))}
              className="border border-line bg-surface"
            >
              <Minus className="size-5" aria-hidden />
            </IconButton>
            <output aria-live="polite" className="min-w-24 text-center font-medium tabular-nums">
              {servingsLabel(servings)}
            </output>
            <IconButton
              label="Más raciones"
              disabled={servings >= MAX_SERVINGS}
              onClick={() => setServings(stepServings(servings, 1))}
              className="border border-line bg-surface"
            >
              <Plus className="size-5" aria-hidden />
            </IconButton>
          </fieldset>
          {/* A row of their own: beside the servings they would not fit a phone. */}
          <div className="flex basis-full gap-2">
            <Button variant="outline" className="flex-1" onClick={() => setPlanning(true)}>
              <CalendarPlus className="size-5" aria-hidden />
              Añadir al menú
            </Button>
            <Button className="flex-1" onClick={() => setCooking(true)}>
              <ChefHat className="size-5" aria-hidden />
              Cocinar
            </Button>
          </div>
          {/* Said here, in the view: a toast would stay behind this sheet. */}
          {planned && (
            <output className="flex basis-full items-center gap-1.5 px-1 text-sm font-medium text-accent">
              <Check className="size-4 shrink-0" aria-hidden />
              Añadida al menú del {planned}.
            </output>
          )}
        </div>

        {!onlyDetail && (
          // Two ways to see the same recipe: at a glance, for whoever knows it, or everything.
          <fieldset
            aria-label="Cómo verla"
            className="min-w-0 grid grid-cols-2 gap-1 rounded-xl bg-paper p-1"
          >
            {(
              [
                [false, 'Resumen'],
                [true, 'Detalle'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={label}
                type="button"
                aria-pressed={detail === value}
                onClick={() => setDetail(value)}
                className={cx(
                  'min-h-10 rounded-lg px-3 font-medium transition-colors',
                  detail === value ? 'bg-surface text-ink ring-1 ring-line' : 'text-ink-soft',
                )}
              >
                {label}
              </button>
            ))}
          </fieldset>
        )}
        {/* Both stay mounted: what was folded or ticked in one is still so after the other. */}
        <div hidden={showDetail}>
          <RecipeSummary ingredients={ingredients} steps={steps} servings={servings} />
        </div>
        <div hidden={!showDetail}>
          <RecipeDetail
            recipe={recipe}
            steps={steps}
            servings={servings}
            out={out}
            onToggle={toggle}
          />
        </div>
        {ingredients.length === 0 && steps.length === 0 && (
          <p className="text-ink-soft">
            Esta receta todavía no tiene ingredientes ni pasos. Añádelos con «Editar».
          </p>
        )}
        {onBack && (
          <Button variant="outline" className="justify-self-start" onClick={onBack}>
            Volver a la comida
          </Button>
        )}
      </div>

      {cooking && (
        <CookingMode
          recipe={recipe}
          servings={servings}
          meal={meal}
          following={following}
          onBack={() => setCooking(false)}
          onPrepared={onPrepared}
          onDone={onDone}
        />
      )}

      <Sheet open={planning} onClose={() => setPlanning(false)} title="Añadir al menú">
        <AddToMenu
          recipe={recipe}
          servings={servings}
          onDone={(where) => {
            setPlanned(where)
            setPlanning(false)
          }}
        />
      </Sheet>

      <Sheet open={editing} onClose={() => setEditing(false)} title="Editar receta">
        <RecipeForm
          recipe={recipe}
          onDone={() => {
            // The ticks go by place in the list, and the list may have just changed.
            setOut(new Set())
            setEditing(false)
          }}
        />
      </Sheet>
    </>
  )
}
