// Menú: the seven days of the selected week, each with its four meals.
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
import { LoadError, Loading, Panel } from '../../ui/Page'
import { Sheet } from '../../ui/Sheet'
import { CookingMode } from './CookingMode'
import { followingMeals } from './cooking'
import { MealForm } from './MealForm'
import { mealDetails } from './menu'
import { mealName, SLOT_LABELS, SLOTS, type Slot } from './slots'
import type { Week } from './useWeek'
import { WeekNav } from './WeekNav'

type Editing = { day: string; slot: Slot; meal?: Meal; cooking: boolean } | null

export function MenuTab({ week }: { week: Week }) {
  const date = today()
  const { monday } = week
  const meals = $api.useQuery('get', '/api/meals', {
    params: { query: { start: monday, end: addDays(monday, 6) } },
  })
  // Asked here so the form opens with its recipes already loaded; the cooking view reads them too.
  const recipes = $api.useQuery('get', '/api/recipes')
  const [editing, setEditing] = useState<Editing>(null)
  const recipe = recipes.data?.find((candidate) => candidate.id === editing?.meal?.recipe_id)
  const cooking = editing?.cooking === true && recipe !== undefined

  return (
    <>
      <WeekNav week={week} />
      {meals.isPending ? (
        <Loading />
      ) : meals.isError ? (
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
                          onClick={() => setEditing({ day, slot, meal, cooking: false })}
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
            : cooking
              ? recipe.name
              : `${SLOT_LABELS[editing.slot]} del ${formatWeekday(editing.day).toLowerCase()}`
        }
      >
        {editing && (
          <>
            {/* Hidden, not removed, while the recipe shows: what was typed is still there after. */}
            <div hidden={cooking}>
              <MealForm
                day={editing.day}
                slot={editing.slot}
                meal={editing.meal}
                onShowRecipe={recipe && (() => setEditing({ ...editing, cooking: true }))}
                onDone={() => setEditing(null)}
              />
            </div>
            {cooking && editing.meal && (
              <CookingMode
                recipe={recipe}
                meal={editing.meal}
                following={followingMeals(meals.data ?? [], editing.meal)}
                onBack={() => setEditing({ ...editing, cooking: false })}
                onDone={() => setEditing(null)}
              />
            )}
          </>
        )}
      </Sheet>
    </>
  )
}

function SlotButton({ slot, meal, onClick }: { slot: Slot; meal?: Meal; onClick: () => void }) {
  const details = meal && mealDetails(meal)
  return (
    <button
      type="button"
      onClick={onClick}
      className={cx(
        'grid min-h-11 w-full grid-cols-[5.5rem_minmax(0,1fr)] items-baseline gap-x-2 rounded-lg border-l-[3px] px-3 py-2 text-left transition-colors sm:block',
        meal ? 'border-accent bg-accent-soft' : 'border-transparent hover:bg-accent-soft',
      )}
    >
      <span className="text-sm text-ink-soft sm:block">{SLOT_LABELS[slot]}</span>
      {meal ? (
        <span className="block min-w-0">
          <span className="block font-medium">{mealName(meal)}</span>
          {details && <span className="block text-sm text-ink-soft">{details}</span>}
          {meal.note && <span className="block text-sm text-ink-soft">{meal.note}</span>}
        </span>
      ) : (
        <span className="text-ink-faint sm:block">Añadir</span>
      )}
    </button>
  )
}
