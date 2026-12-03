// The log: the workouts of the last weeks, grouped by the week they belong to.
import type { Workout } from '../../api/client'
import { addDays, formatShortDay, formatSpan, mondayOf } from '../../lib/dates'
import { workoutResult } from './week'

/** How many weeks the log shows, the current one included. */
export const LOG_WEEKS = 8

/** First and last day of the log: whole weeks, ending with the current one. */
export function logRange(today: string): { start: string; end: string } {
  const monday = mondayOf(today)
  return { start: addDays(monday, -7 * (LOG_WEEKS - 1)), end: addDays(monday, 6) }
}

/** Workouts by week, keeping the order given (the API's: newest first). */
export function byWeek(workouts: readonly Workout[]): { monday: string; workouts: Workout[] }[] {
  const weeks = new Map<string, Workout[]>()
  for (const workout of workouts) {
    const monday = mondayOf(workout.day)
    weeks.set(monday, [...(weeks.get(monday) ?? []), workout])
  }
  return [...weeks].map(([monday, list]) => ({ monday, workouts: list }))
}

/** "lun 23 nov, 18:05 – 18:51, Hecho, 45 min, esfuerzo 7, dolor 2". */
export function workoutDetail(workout: Workout, timeZone?: string | null): string {
  const parts = [formatShortDay(workout.day)]
  if (workout.started_at && workout.ended_at) {
    parts.push(formatSpan(workout.started_at, workout.ended_at, timeZone))
  }
  parts.push(workoutResult(workout))
  if (workout.effort != null) parts.push(`esfuerzo ${workout.effort}`)
  if (workout.pain != null) parts.push(`dolor ${workout.pain}`)
  return parts.join(', ')
}
