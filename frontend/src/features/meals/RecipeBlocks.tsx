// What a recipe's view shows of the recipe itself, in its two ways: `RecipeSummary`, the
// ingredients and the steps at a glance, for whoever already knows the dish; and `RecipeDetail`,
// everything it has, in blocks that fold, with ingredients to tick off. Both only read.
import { ChevronDown } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'

import { $api, type Ingredient, type Recipe } from '../../api/client'
import { cx } from '../../lib/cx'
import { Tick } from '../../ui/Tick'
import { stepParts } from './cooking'
import { ingredientAmount } from './reading'
import { atHome, stretchAmount } from './stretch'

/** The step exactly as written; only the minutes it says are made to stand out. */
export function StepText({ step }: { step: string }) {
  return stepParts(step).map((part, position) =>
    part.minutes ? (
      <strong
        // oxlint-disable-next-line react/no-array-index-key -- pieces of one text
        key={position}
        className="rounded-md bg-accent-soft px-1.5 py-0.5 font-semibold whitespace-nowrap text-accent"
      >
        {part.text}
      </strong>
    ) : (
      part.text
    ),
  )
}

/** The recipe at a glance: what goes in and what is done, short enough to fit a screen. */
export function RecipeSummary({
  ingredients,
  steps,
  servings,
}: {
  ingredients: readonly Ingredient[]
  steps: readonly string[]
  servings: number
}) {
  return (
    <div className="grid gap-4">
      {ingredients.length > 0 && (
        <section className="grid gap-1.5">
          <h3 className="font-display text-lg font-semibold">Ingredientes</h3>
          <ul aria-label="Ingredientes" className="grid gap-x-6 sm:grid-cols-2">
            {ingredients.map((ingredient, index) => (
              // Nothing else identifies an ingredient: the same name can appear twice.
              // oxlint-disable-next-line react/no-array-index-key
              <li key={index} className="flex justify-between gap-3 border-b border-line py-1.5">
                <span className="min-w-0">{ingredient.name}</span>
                <span className="font-medium whitespace-nowrap text-accent tabular-nums">
                  {ingredientAmount(ingredient, servings)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {steps.length > 0 && (
        <section className="grid gap-1.5">
          <h3 className="font-display text-lg font-semibold">Pasos</h3>
          <ol aria-label="Pasos" className="grid gap-2">
            {steps.map((step, index) => (
              // oxlint-disable-next-line react/no-array-index-key -- two steps can say the same
              <li key={index} className="flex gap-2.5">
                <span aria-hidden className="w-4 shrink-0 font-semibold text-accent tabular-nums">
                  {index + 1}
                </span>
                <p className="min-w-0 leading-snug [overflow-wrap:anywhere]">
                  <StepText step={step} />
                </p>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  )
}

/** The whole recipe, in blocks that fold. A block with nothing in it is not there. */
export function RecipeDetail({
  recipe,
  steps,
  servings,
  out,
  onToggle,
}: {
  recipe: Recipe
  steps: readonly string[]
  servings: number
  /** The ingredients already out on the counter, by their place in the list. */
  out: ReadonlySet<number>
  onToggle: (index: number) => void
}) {
  const ingredients = recipe.ingredients ?? []
  const stretch = recipe.stretch ?? []
  const empty =
    ingredients.length === 0 && steps.length === 0 && stretch.length === 0 && !recipe.notes
  if (empty) return null
  return (
    <div className="divide-y divide-line border-y border-line">
      {ingredients.length > 0 && (
        <Fold title="Ingredientes" count={ingredients.length} startsOpen>
          <p className="mb-2 text-sm text-ink-soft">Marca lo que ya tienes fuera.</p>
          <ul
            aria-label="Ingredientes"
            className="divide-y divide-line rounded-2xl border border-line"
          >
            {ingredients.map((ingredient, index) => {
              const isOut = out.has(index)
              return (
                // Nothing else identifies an ingredient: the same name can appear twice.
                // oxlint-disable-next-line react/no-array-index-key
                <li key={index}>
                  <label className="flex min-h-12 cursor-pointer items-center gap-3 px-3 py-2">
                    <Tick
                      label={`${ingredient.name}: ya lo tengo fuera`}
                      checked={isOut}
                      onChange={() => onToggle(index)}
                    />
                    <span className={cx('min-w-0 flex-1', isOut && 'text-ink-faint line-through')}>
                      {ingredient.name}
                    </span>
                    <span
                      className={cx(
                        'font-medium whitespace-nowrap tabular-nums',
                        isOut ? 'text-ink-faint' : 'text-accent',
                      )}
                    >
                      {ingredientAmount(ingredient, servings)}
                    </span>
                  </label>
                </li>
              )
            })}
          </ul>
        </Fold>
      )}
      {steps.length > 0 && (
        <Fold title="Pasos" count={steps.length} startsOpen>
          <ol aria-label="Pasos" className="grid gap-2">
            {steps.map((step, index) => (
              // oxlint-disable-next-line react/no-array-index-key -- two steps can say the same
              <li key={index} className="flex gap-3 rounded-2xl border border-line p-3">
                <span
                  aria-hidden
                  className="flex size-7 shrink-0 items-center justify-center rounded-full bg-accent text-sm font-semibold text-on-accent"
                >
                  {index + 1}
                </span>
                <p className="min-w-0 pt-0.5 leading-snug [overflow-wrap:anywhere]">
                  <StepText step={step} />
                </p>
              </li>
            ))}
          </ol>
        </Fold>
      )}
      {stretch.length > 0 && (
        <Fold title="Si se queda corta" count={stretch.length}>
          <StretchList items={stretch} />
        </Fold>
      )}
      {recipe.notes && (
        <Fold title="Notas">
          <p className="whitespace-pre-line text-ink-soft [overflow-wrap:anywhere]">
            {recipe.notes}
          </p>
        </Fold>
      )}
    </div>
  )
}

/** A block of the recipe that folds away under its title. */
function Fold({
  title,
  count,
  startsOpen = false,
  children,
}: {
  title: string
  /** How many things it holds, shown next to the title. */
  count?: number
  startsOpen?: boolean
  children: ReactNode
}) {
  const [open, setOpen] = useState(startsOpen)
  const id = useId()
  return (
    <section>
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
          className="flex min-h-12 w-full items-center gap-2 text-left"
        >
          <span className="font-display text-lg font-semibold">{title}</span>
          {count !== undefined && (
            <span className="rounded-full bg-paper px-2 py-0.5 text-sm text-ink-soft">{count}</span>
          )}
          <ChevronDown
            className={cx(
              'ml-auto size-5 text-ink-soft transition-transform',
              open && 'rotate-180',
            )}
            aria-hidden
          />
        </button>
      </h3>
      <div id={id} hidden={!open} className="pb-4">
        {children}
      </div>
    </section>
  )
}

/** How to stretch the recipe if it falls short, with what the pantry has of each thing. */
export function StretchList({ items }: { items: Ingredient[] }) {
  // Only read: stretching never takes from the pantry.
  const pantry = $api.useQuery('get', '/api/pantry')
  return (
    <>
      <p className="mb-2 text-sm text-ink-soft">Por cada ración más, añade:</p>
      <ul className="divide-y divide-line rounded-2xl border border-line">
        {items.map((item, index) => (
          // oxlint-disable-next-line react/no-array-index-key -- nothing else identifies a line
          <li key={index} className="grid gap-0.5 px-3 py-2.5">
            <span className="flex justify-between gap-3">
              <span className="min-w-0">{item.name}</span>
              <span className="font-medium whitespace-nowrap text-accent">
                {stretchAmount(item)}
              </span>
            </span>
            {pantry.data && (
              <span className="text-sm text-ink-soft">{atHome(item, pantry.data)}</span>
            )}
          </li>
        ))}
      </ul>
    </>
  )
}
