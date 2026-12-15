// Menú: the seven days of the selected week, each with its meals (`MenuDay.tsx`), and the ways
// to copy them (`MenuTools.tsx`). A tap on a planned meal opens its recipe; its form is beside it.
import { useEffect, useRef, useState } from 'react'

import { $api, type Meal } from '../../api/client'
import { addDays, formatWeekday, today, weekDays } from '../../lib/dates'
import { LoadError, Loading, Panel } from '../../ui/Page'
import { Sheet } from '../../ui/Sheet'
import { CookingMode } from './CookingMode'
import { recipeEmoji } from './emoji'
import { followingMeals } from './cooking'
import { MealForm } from './MealForm'
import { foldedDays } from './menu'
import { MenuDay } from './MenuDay'
import { MenuTools } from './MenuTools'
import { PantryUseOffer } from './PantryOffers'
import { RecipeView } from './RecipeView'
import { SLOT_LABELS, type Slot } from './slots'
import type { Week } from './useWeek'
import { WeekNav } from './WeekNav'

/** What the sheet of a slot shows: its form, the recipe to read, or the recipe to cook. */
type Showing = 'form' | 'recipe' | 'cooking'

type Editing = { day: string; slot: Slot; meal?: Meal; showing: Showing } | null

export function MenuTab({ week }: { week: Week }) {
  const date = today()
  const { monday } = week
  const meals = $api.useQuery('get', '/api/meals', {
    params: { query: { start: monday, end: addDays(monday, 6) } },
  })
  // Asked here so the form opens with its recipes already loaded; the cooking view reads them too.
  const recipes = $api.useQuery('get', '/api/recipes')
  const [editing, setEditing] = useState<Editing>(null)
  // The days gone that were unfolded (a phone folds them), and the week they belong to.
  const [unfolded, setUnfolded] = useState<{ monday: string; days: string[] }>({ monday, days: [] })
  const folding = foldedDays(monday, date)
  // The meals just marked prepared, offered to take what they used from the pantry.
  const [cooked, setCooked] = useState<number[] | null>(null)
  const recipe = recipes.data?.find((candidate) => candidate.id === editing?.meal?.recipe_id)
  const wanted: Showing = editing?.showing ?? 'form'
  // A recipe asked for before the recipes arrive is waited for, not swapped for the form.
  const waiting = wanted !== 'form' && recipes.isPending
  const showing: Showing = waiting || recipe !== undefined ? wanted : 'form'
  // A recipe deleted from its own view takes the sheet with it: the form underneath still holds
  // the meal as it was, with a recipe that no longer exists.
  if (editing && editing.showing !== 'form' && recipes.data && recipe === undefined) {
    setEditing(null)
  }

  // A phone opens the week with today in view: the days before it are folded, not gone.
  const todayRef = useRef<HTMLElement>(null)
  const loaded = meals.data !== undefined
  useEffect(() => {
    // As little as it takes to see the whole day; nothing when it already is, or on another week.
    if (loaded && window.matchMedia('(max-width: 639px)').matches) {
      todayRef.current?.scrollIntoView({ block: 'nearest' })
    }
  }, [loaded, monday])

  const recipeOf = (meal: Meal) =>
    recipes.data?.find((candidate) => candidate.id === meal.recipe_id)

  /** The drawing of a planned meal: its recipe's. Free text has none. */
  function mealEmoji(meal: Meal): string {
    if (meal.recipe_id == null) return ''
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
      <WeekNav week={week}>
        <MenuTools monday={monday} meals={meals.data} />
      </WeekNav>
      {meals.isPending ? (
        <Loading />
      ) : meals.isLoadingError ? (
        <LoadError retry={() => void meals.refetch()} />
      ) : (
        <Panel className="divide-y divide-line">
          {weekDays(monday).map((day) => {
            const folds = folding.includes(day)
            const open = unfolded.monday === monday && unfolded.days.includes(day)
            return (
              <MenuDay
                key={day}
                ref={day === date ? todayRef : undefined}
                day={day}
                date={date}
                meals={meals.data.filter((candidate) => candidate.day === day)}
                emojiOf={mealEmoji}
                // Until the recipes arrive, a meal planned with one is taken to have it: a tap
                // means the same before and after, and the card does not change under the finger.
                hasRecipe={(meal) =>
                  meal.recipe_id != null && (recipes.isPending || recipeOf(meal) !== undefined)
                }
                folded={folds ? !open : undefined}
                onFold={(folded) => {
                  const days = (unfolded.monday === monday ? unfolded.days : []).filter(
                    (other) => other !== day,
                  )
                  setUnfolded({ monday, days: folded ? days : [...days, day] })
                }}
                onRead={(meal) => setEditing({ day, slot: meal.slot, meal, showing: 'recipe' })}
                onEdit={(slot, meal) => setEditing({ day, slot, meal, showing: 'form' })}
              />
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
            : showing !== 'form'
              ? (recipe?.name ?? editing.meal?.recipe_name ?? '')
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
            {waiting && <Loading />}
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
    </>
  )
}
