import type { Meal } from '../../api/client'
import { fromIso, mondayOf, toIso, weekDays } from '../../lib/dates'
import { formatNumber } from '../../lib/money'

/** The Monday of the week `?semana=` asks for; the week of `date` when absent or not a day. */
export function weekOfParam(param: string | null, date: string): string {
  if (param === null || !/^\d{4}-\d{2}-\d{2}$/.test(param)) return mondayOf(date)
  // "2026-02-31" has the right shape and is no day: it would not survive the round trip.
  return mondayOf(toIso(fromIso(param)) === param ? param : date)
}

/** What a slot says under the meal's name: "2 raciones, ya preparado". Empty for a plain meal. */
export function mealDetails(meal: Pick<Meal, 'servings' | 'prepared'>): string {
  const servings = meal.servings === 1 ? '' : `${formatNumber(meal.servings)} raciones`
  if (!meal.prepared) return servings
  return servings ? `${servings}, ya preparado` : 'Ya preparado'
}

/** The days of a week a meal can still be planned for from a recipe: from `date` on. */
export function daysToPlan(monday: string, date: string): string[] {
  return weekDays(monday).filter((day) => day >= date)
}

/**
 * The days of a week that start folded away on a phone: the ones already gone, in the week that
 * holds `date`. Another week is looked at whole, so nothing of it is folded.
 */
export function foldedDays(monday: string, date: string): string[] {
  const days = weekDays(monday)
  return days.includes(date) ? days.filter((day) => day < date) : []
}

/** What a folded day says of itself: "3 comidas", or that nothing was planned. */
export function daySummary(count: number): string {
  if (count === 0) return 'Nada planificado'
  return count === 1 ? '1 comida' : `${count} comidas`
}
