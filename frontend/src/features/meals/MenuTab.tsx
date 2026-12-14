// Menú: the seven days of the selected week, each with its four meals, and ways to copy them.
import { useState } from 'react'

import { $api, type Meal } from '../../api/client'
import { cx } from '../../lib/cx'
import {
  addDays,
  formatDayMonth,
  formatLongDay,
  formatWeekday,
  today,
  weekDays,
} from '../../lib/dates'
import { Button } from '../../ui/Button'
import { LoadError, Loading, Panel } from '../../ui/Page'
import { Sheet } from '../../ui/Sheet'
import { CookingMode } from './CookingMode'
import { recipeEmoji } from './emoji'
import { FoodEmoji } from './FoodEmoji'
import { CopyFromWeek, CopyToNextWeek } from './CopyMenu'
import { followingMeals } from './cooking'
import { MealForm } from './MealForm'
import { mealDetails } from './menu'
import { MenuTemplates } from './MenuTemplates'
import { PantryUseOffer } from './PantryOffers'
import { RecipeView } from './RecipeView'
import { mealName, SLOT_LABELS, SLOTS, slotAccent, type Slot } from './slots'
import type { Week } from './useWeek'
import { WeekNav } from './WeekNav'

/** What the sheet of a slot shows: its form, the recipe to read, or the recipe to cook. */
type Showing = 'form' | 'recipe' | 'cooking'

type Editing = { day: string; slot: Slot; meal?: Meal; showing: Showing } | null

/** The sheets that copy a menu into a week, by their title. */
const TOOLS = {
  from: 'Copiar de otra semana',
  next: 'Copiar a la semana siguiente',
  templates: 'Plantillas',
} as const

type Tool = keyof typeof TOOLS

export function MenuTab({ week }: { week: Week }) {
  const date = today()
  const { monday } = week
  const meals = $api.useQuery('get', '/api/meals', {
    params: { query: { start: monday, end: addDays(monday, 6) } },
  })
  // Asked here so the form opens with its recipes already loaded; the cooking view reads them too.
  const recipes = $api.useQuery('get', '/api/recipes')
  const [editing, setEditing] = useState<Editing>(null)
  const [tool, setTool] = useState<Tool | null>(null)
  // The meals just marked prepared, offered to take what they used from the pantry.
  const [cooked, setCooked] = useState<number[] | null>(null)
  const recipe = recipes.data?.find((candidate) => candidate.id === editing?.meal?.recipe_id)
  const showing: Showing = recipe === undefined ? 'form' : (editing?.showing ?? 'form')
  // A recipe deleted from its own view takes the sheet with it: the form underneath still holds
  // the meal as it was, with a recipe that no longer exists.
  if (editing && editing.showing !== 'form' && recipes.data && recipe === undefined) {
    setEditing(null)
  }

  /** The drawing of a planned meal: its recipe's. Free text has none. */
  function mealEmoji(meal: Meal | undefined): string {
    if (meal?.recipe_id == null) return ''
    const planned = recipes.data?.find((candidate) => candidate.id === meal.recipe_id)
    // Until the recipes load, the name the meal carries is enough to pick one.
    return planned ? recipeEmoji(planned) : recipeEmoji({ name: meal.recipe_name ?? '' })
  }

  /** Close the meal and offer the pantry, unless its recipe lists nothing to take. */
  function offerPantry(prepared: Meal[]) {
    setEditing(null)
    // A recipe not in the list (archived) may still have ingredients: the offer will say.
    const hasIngredients = prepared.some((meal) => {
      const found = recipes.data?.find((candidate) => candidate.id === meal.recipe_id)
      return found === undefined || (found.ingredients ?? []).length > 0
    })
    if (hasIngredients) {
      setCooked(prepared.map((meal) => meal.id))
    }
  }

  return (
    <>
      <WeekNav week={week} />
      <div className="mb-4 flex flex-wrap gap-2">
        {(Object.keys(TOOLS) as Tool[]).map((key) => (
          <Button key={key} variant="outline" onClick={() => setTool(key)}>
            {TOOLS[key]}
          </Button>
        ))}
      </div>
      {meals.isPending ? (
        <Loading />
      ) : meals.isLoadingError ? (
        <LoadError retry={() => void meals.refetch()} />
      ) : (
        <Panel className="divide-y divide-line">
          {weekDays(monday).map((day) => {
            const isToday = day === date
            return (
              <section
                key={day}
                aria-label={formatLongDay(day)}
                className="grid gap-x-3 gap-y-1.5 px-4 py-3 sm:grid-cols-[6rem_minmax(0,1fr)]"
              >
                <p
                  className={cx(
                    'flex items-baseline gap-2 sm:block sm:pt-2',
                    day < date && 'text-ink-faint',
                  )}
                >
                  <span
                    className={cx('font-display font-semibold sm:block', isToday && 'text-accent')}
                  >
                    {isToday ? 'Hoy' : formatWeekday(day)}
                  </span>
                  <span className="text-sm text-ink-soft sm:block">{formatDayMonth(day)}</span>
                </p>
                {/* Stacked on a phone, side by side when there is room: never a wide table. */}
                <ul className="grid gap-1.5 sm:grid-cols-2 xl:grid-cols-4">
                  {SLOTS.map((slot) => {
                    const meal = meals.data.find(
                      (candidate) => candidate.day === day && candidate.slot === slot,
                    )
                    return (
                      <li key={slot}>
                        <SlotButton
                          slot={slot}
                          meal={meal}
                          emoji={mealEmoji(meal)}
                          onClick={() => setEditing({ day, slot, meal, showing: 'form' })}
                        />
                      </li>
                    )
                  })}
                </ul>
              </section>
            )
          })}
        </Panel>
      )}

      <Sheet
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={
          !editing
            ? ''
            : showing !== 'form' && recipe
              ? recipe.name
              : `${SLOT_LABELS[editing.slot]} del ${formatWeekday(editing.day).toLowerCase()}`
        }
      >
        {editing && (
          <>
            {/* Hidden, not removed, while the recipe shows: what was typed is still there after. */}
            <div hidden={showing !== 'form'}>
              <MealForm
                day={editing.day}
                slot={editing.slot}
                meal={editing.meal}
                onShowRecipe={recipe && (() => setEditing({ ...editing, showing: 'recipe' }))}
                onCook={recipe && (() => setEditing({ ...editing, showing: 'cooking' }))}
                onPrepared={(saved) => offerPantry([saved])}
                onDone={() => setEditing(null)}
              />
            </div>
            {recipe && editing.meal && showing === 'recipe' && (
              <RecipeView
                recipe={recipe}
                servings={editing.meal.servings}
                meal={editing.meal}
                following={followingMeals(meals.data ?? [], editing.meal)}
                onBack={() => setEditing({ ...editing, showing: 'form' })}
                onPrepared={offerPantry}
                onDone={() => setEditing(null)}
              />
            )}
            {recipe && editing.meal && showing === 'cooking' && (
              <CookingMode
                recipe={recipe}
                servings={editing.meal.servings}
                meal={editing.meal}
                following={followingMeals(meals.data ?? [], editing.meal)}
                onBack={() => setEditing({ ...editing, showing: 'form' })}
                onPrepared={offerPantry}
                onDone={() => setEditing(null)}
              />
            )}
          </>
        )}
      </Sheet>

      <Sheet
        open={cooked !== null}
        onClose={() => setCooked(null)}
        title="¿Descontar de la despensa?"
      >
        {cooked && <PantryUseOffer mealIds={cooked} onDone={() => setCooked(null)} />}
      </Sheet>

      <Sheet open={tool !== null} onClose={() => setTool(null)} title={tool ? TOOLS[tool] : ''}>
        {tool === 'from' && (
          <CopyFromWeek monday={monday} meals={meals.data} onDone={() => setTool(null)} />
        )}
        {tool === 'next' && (
          <CopyToNextWeek monday={monday} meals={meals.data} onDone={() => setTool(null)} />
        )}
        {tool === 'templates' && (
          <MenuTemplates monday={monday} meals={meals.data} onDone={() => setTool(null)} />
        )}
      </Sheet>
    </>
  )
}

function SlotButton({
  slot,
  meal,
  emoji,
  onClick,
}: {
  slot: Slot
  meal?: Meal
  /** The drawing of the planned meal; empty for the neutral mark. */
  emoji: string
  onClick: () => void
}) {
  const details = meal && mealDetails(meal)
  return (
    <button
      type="button"
      onClick={onClick}
      // Each meal of the day in its own colour: the edge, the wash and the slot's name.
      style={slotAccent(slot)}
      className={cx(
        'grid min-h-11 w-full grid-cols-[5.5rem_minmax(0,1fr)] items-baseline gap-x-2 rounded-lg border-l-[3px] px-3 py-2 text-left transition-colors sm:block',
        meal ? 'border-accent bg-accent-soft' : 'border-transparent hover:bg-accent-soft',
      )}
    >
      <span className="text-sm font-medium text-accent sm:block">{SLOT_LABELS[slot]}</span>
      {meal ? (
        <span className="flex min-w-0 items-start gap-2">
          <FoodEmoji emoji={emoji} />
          <span className="block min-w-0">
            <span className="block font-medium">{mealName(meal)}</span>
            {details && <span className="block text-sm text-ink-soft">{details}</span>}
            {meal.note && <span className="block text-sm text-ink-soft">{meal.note}</span>}
          </span>
        </span>
      ) : (
        <span className="text-ink-faint sm:block">Añadir</span>
      )}
    </button>
  )
}
