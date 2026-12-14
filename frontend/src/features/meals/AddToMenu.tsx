// Añadir al menú: a recipe, taken from its own view to a day and a meal of a week. It only plans
// what is free: a meal already planned is shown where it is and is changed from the menu itself.
import { useState } from 'react'

import { $api, type Recipe } from '../../api/client'
import { cx } from '../../lib/cx'
import {
  addDays,
  formatDayMonth,
  formatLongDay,
  formatWeekday,
  mondayOf,
  today,
} from '../../lib/dates'
import { Button } from '../../ui/Button'
import { LoadError, Loading } from '../../ui/Page'
import { daysToPlan } from './menu'
import { servingsLabel } from './reading'
import { mealName, SLOT_LABELS, SLOTS, slotAccent, type Slot } from './slots'
import { WeekNav } from './WeekNav'

type Props = {
  recipe: Recipe
  /** The servings it is planned for: the ones its view shows. */
  servings: number
  /** Planned: `where` is the day and the meal, to say so ("martes 1 dic (cena)"). */
  onDone: (where: string) => void
}

export function AddToMenu({ recipe, servings, onDone }: Props) {
  const date = today()
  const current = mondayOf(date)
  // A week of its own, not the menu's: looking at another one here does not move the menu.
  const [monday, setMonday] = useState(current)
  const [chosen, setChosen] = useState<{ day: string; slot: Slot } | null>(null)
  const meals = $api.useQuery('get', '/api/meals', {
    params: { query: { start: monday, end: addDays(monday, 6) } },
  })
  const save = $api.useMutation('put', '/api/meals/{day}/{slot}')
  const taken = (day: string, slot: Slot) =>
    meals.data?.find((meal) => meal.day === day && meal.slot === slot)
  // The week may be refreshed after a meal was chosen (planned meanwhile from elsewhere): a
  // choice that is no longer free is no choice, or saving it would replace that meal.
  const free = chosen !== null && meals.data !== undefined && !taken(chosen.day, chosen.slot)

  function changeWeek(next: string) {
    setMonday(next)
    setChosen(null)
  }

  function add() {
    if (!chosen || !free) return
    const { day, slot } = chosen
    save.mutate(
      {
        params: { path: { day, slot } },
        body: { recipe_id: recipe.id, title: '', servings, note: '', prepared: false },
      },
      {
        onSuccess: () =>
          onDone(
            `${formatWeekday(day).toLowerCase()} ${formatDayMonth(day)} (${SLOT_LABELS[slot].toLowerCase()})`,
          ),
      },
    )
  }

  return (
    <div className="grid gap-4">
      <p className="text-ink-soft">
        Elige el día y la comida. Se añade para {servingsLabel(servings)}.
      </p>
      <div>
        <WeekNav week={{ monday, current, setMonday: changeWeek }} />
        {meals.isPending ? (
          <Loading />
        ) : meals.isLoadingError ? (
          <LoadError retry={() => void meals.refetch()} />
        ) : (
          <div className="grid gap-3">
            {monday < current && <p className="text-ink-soft">Esa semana ya ha pasado.</p>}
            {daysToPlan(monday, date).map((day) => (
              <section key={day} aria-label={formatLongDay(day)} className="grid gap-1.5">
                <p className="flex items-baseline gap-2">
                  <span className={cx('font-display font-semibold', day === date && 'text-accent')}>
                    {day === date ? 'Hoy' : formatWeekday(day)}
                  </span>
                  <span className="text-sm text-ink-soft">{formatDayMonth(day)}</span>
                </p>
                <ul className="grid grid-cols-4 gap-1.5">
                  {SLOTS.map((slot) => {
                    const planned = taken(day, slot)
                    const picked = free && chosen.day === day && chosen.slot === slot
                    return (
                      <li key={slot} style={slotAccent(slot)} className="min-w-0">
                        <button
                          type="button"
                          disabled={planned !== undefined}
                          aria-pressed={picked}
                          onClick={() => setChosen(picked ? null : { day, slot })}
                          className={cx(
                            'grid min-h-12 w-full gap-0.5 rounded-xl border px-1.5 py-1.5 text-center transition-colors',
                            planned
                              ? 'border-transparent bg-paper text-ink-faint'
                              : picked
                                ? 'border-accent bg-accent text-on-accent'
                                : 'border-line bg-surface hover:border-accent',
                          )}
                        >
                          <span
                            className={cx(
                              'truncate text-sm font-medium',
                              !planned && !picked && 'text-accent',
                            )}
                          >
                            {SLOT_LABELS[slot]}
                          </span>
                          <span
                            className={cx(
                              'truncate text-xs',
                              !planned && !picked && 'text-ink-soft',
                            )}
                          >
                            {planned ? mealName(planned) : picked ? 'Elegida' : 'Libre'}
                          </span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>
      {/* Always in reach: the week is longer than a phone's screen. */}
      <div className="sticky bottom-0 -mb-2 flex justify-end bg-surface py-2">
        <Button disabled={!free || save.isPending} onClick={add}>
          Añadir al menú
        </Button>
      </div>
    </div>
  )
}
