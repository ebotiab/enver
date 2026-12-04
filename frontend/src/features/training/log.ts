// The log: the workouts of the last weeks, grouped by the week they belong to, and what each one
// was, in figures rather than sentences.
import type { Workout } from '../../api/client'
import {
  addDays,
  formatDayMonth,
  formatDuration,
  formatSpan,
  mondayOf,
  UNDER_A_MINUTE,
} from '../../lib/dates'
import { movedKg } from './guided'
import { formatKg, readNumber, setLabel, type SetDraft } from './progress'
import { performed } from './week'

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

/**
 * The sessions of each week of the log, oldest first, a week without any included: a workout that
 * was not done is not a session.
 */
export function weekBars(
  workouts: readonly Workout[],
  today: string,
): { monday: string; sessions: number }[] {
  const first = logRange(today).start
  const bars = Array.from({ length: LOG_WEEKS }, (_, index) => ({
    monday: addDays(first, 7 * index),
    sessions: 0,
  }))
  for (const workout of workouts) {
    const bar = bars.find((candidate) => candidate.monday === mondayOf(workout.day))
    if (bar && performed(workout)) bar.sessions += 1
  }
  return bars
}

/** "Esta semana", or "23 nov – 29 nov". */
export function weekTitle(monday: string, today: string): string {
  if (monday === mondayOf(today)) return 'Esta semana'
  return `${formatDayMonth(monday, today)} – ${formatDayMonth(addDays(monday, 6), today)}`
}

/** "45 min", "2 h 5 min", or «<1 min» for a guided workout that lasted less; null without time. */
export function workoutDuration(workout: Workout): string | null {
  if (workout.started_at && workout.ended_at) {
    const lasted = Date.parse(workout.ended_at) - Date.parse(workout.started_at)
    if (lasted >= 0 && lasted < 60_000) return UNDER_A_MINUTE
  }
  return workout.minutes ? formatDuration(workout.minutes) : null
}

export type FactKey = 'duration' | 'time' | 'effort' | 'pain' | 'sets' | 'kilos'

/** One figure of a workout: what it is ("Duración") and its value ("45 min"). */
export type Fact = { key: FactKey; label: string; value: string }

/** The figures a workout has, in the order they are shown; none for what was not noted. */
export function workoutFacts(workout: Workout, timeZone?: string | null): Fact[] {
  const facts: Fact[] = []
  const duration = workoutDuration(workout)
  if (duration) facts.push({ key: 'duration', label: 'Duración', value: duration })
  if (workout.started_at && workout.ended_at) {
    const value = formatSpan(workout.started_at, workout.ended_at, timeZone)
    facts.push({ key: 'time', label: 'Horario', value })
  }
  if (workout.effort != null) {
    facts.push({ key: 'effort', label: 'Esfuerzo', value: String(workout.effort) })
  }
  if (workout.pain != null) facts.push({ key: 'pain', label: 'Dolor', value: String(workout.pain) })
  const sets = workout.sets ?? []
  if (sets.length > 0) {
    const value = sets.length === 1 ? '1 serie' : `${sets.length} series`
    facts.push({ key: 'sets', label: 'Series', value })
    const kilos = movedKg(sets)
    if (kilos > 0) facts.push({ key: 'kilos', label: 'Kilos movidos', value: formatKg(kilos) })
  }
  return facts
}

/**
 * The sets of one exercise as short labels ("10 × 40 kg"), equal sets in a row counted once:
 * four equal sets read as one label with a count of 4. Sets with neither reps nor load have no
 * label; the number of sets says them.
 */
export function setGroups(sets: readonly SetDraft[]): { label: string; count: number }[] {
  const groups: { label: string; count: number }[] = []
  for (const set of sets) {
    const label = setLabel({ reps: readNumber(set.reps), load_kg: readNumber(set.load) })
    if (!label) continue
    const last = groups.at(-1)
    if (last?.label === label) last.count += 1
    else groups.push({ label, count: 1 })
  }
  return groups
}
