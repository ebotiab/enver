// The plan of one week: which routines fall on each day and what happened with each one.
//
// Routines are independent. Each one is logged on its own, so a workout only ever answers for
// the routine it names: doing the gym session says nothing about the knee routine planned on the
// same day. A paused routine stays in the plan as on hold, never as pending.
import type { Routine, Workout } from '../../api/client'
import { isoWeekday, weekDays } from '../../lib/dates'
import { STATUS_LABELS } from './labels'

export type PlannedState =
  /** A workout with this routine was logged that day (whatever its result). */
  | 'logged'
  /** On hold: shown with its pause note, not asked for. */
  | 'paused'
  /** Planned for today and not logged yet. */
  | 'due'
  /** A past day with nothing logged; it can still be logged late. */
  | 'missed'
  /** A day still to come. */
  | 'upcoming'

export type PlannedRoutine = { routine: Routine; state: PlannedState; workout?: Workout }

export type DayPlan = {
  day: string
  planned: PlannedRoutine[]
  /** Workouts of the day that are not the log of a routine planned on it. */
  others: Workout[]
}

export type WeekSummary = { done: number; total: number; minutes: number }

/** A skipped workout is a record that it was not done: it counts for nothing. */
export function performed(workout: Workout): boolean {
  return workout.status !== 'skipped'
}

export function weekPlan(
  monday: string,
  routines: Routine[],
  workouts: Workout[],
  today: string,
): DayPlan[] {
  return weekDays(monday).map((day) => {
    const dayWorkouts = workouts.filter((workout) => workout.day === day)
    const used = new Set<number>()
    const planned = routines
      .filter((routine) => routine.weekdays?.includes(isoWeekday(day)))
      .map((routine): PlannedRoutine => {
        // Only a workout that names this routine counts for it.
        const workout = dayWorkouts.find(
          (candidate) => candidate.routine_id === routine.id && !used.has(candidate.id),
        )
        if (workout) {
          used.add(workout.id)
          return { routine, state: 'logged', workout }
        }
        if (routine.paused) return { routine, state: 'paused' }
        return { routine, state: day === today ? 'due' : day < today ? 'missed' : 'upcoming' }
      })
    return { day, planned, others: dayWorkouts.filter((workout) => !used.has(workout.id)) }
  })
}

export function weekSummary(days: DayPlan[]): WeekSummary {
  const summary = { done: 0, total: 0, minutes: 0 }
  for (const { planned, others } of days) {
    for (const { routine, workout } of planned) {
      const done = workout !== undefined && performed(workout)
      if (done) summary.done += 1
      // A paused routine is not asked for; one done before it was paused still counts.
      if (done || !routine.paused) summary.total += 1
      if (done) summary.minutes += workout.minutes ?? 0
    }
    for (const workout of others) {
      if (performed(workout)) summary.minutes += workout.minutes ?? 0
    }
  }
  return summary
}

/** "3 de 5 sesiones, 132 min". */
export function formatWeekSummary({ done, total, minutes }: WeekSummary): string {
  const time = minutes > 0 ? `${minutes} min` : ''
  if (total === 0) return time || 'Sin sesiones planificadas'
  const sessions = `${done} de ${total} ${total === 1 ? 'sesión' : 'sesiones'}`
  return time ? `${sessions}, ${time}` : sessions
}

/** How a logged workout went: "Hecho, 45 min". */
export function workoutResult(workout: Workout): string {
  const result = STATUS_LABELS[workout.status]
  return workout.minutes ? `${result}, ${workout.minutes} min` : result
}

/** What a routine asks for: "5 ejercicios, unos 45 min". Empty when it says neither. */
export function routinePlan(routine: Routine): string {
  const parts: string[] = []
  const count = routine.exercises?.length ?? 0
  if (count > 0) parts.push(count === 1 ? '1 ejercicio' : `${count} ejercicios`)
  if (routine.target_minutes) parts.push(`unos ${routine.target_minutes} min`)
  return parts.join(', ')
}
