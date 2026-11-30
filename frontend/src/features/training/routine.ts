// How a routine reads in the list, and the routine form's state turned into what the API takes.
import type { Exercise, Routine } from '../../api/client'

/** ISO weekdays in order, with the short name people use on a calendar and the full one. */
export const WEEKDAYS = [
  { value: 1, short: 'L', name: 'Lunes' },
  { value: 2, short: 'M', name: 'Martes' },
  { value: 3, short: 'X', name: 'Miércoles' },
  { value: 4, short: 'J', name: 'Jueves' },
  { value: 5, short: 'V', name: 'Viernes' },
  { value: 6, short: 'S', name: 'Sábado' },
  { value: 7, short: 'D', name: 'Domingo' },
] as const

/** "L, X, V". */
export function weekdaysLabel(weekdays: readonly number[] | undefined): string {
  const planned = WEEKDAYS.filter((weekday) => weekdays?.includes(weekday.value))
  if (planned.length === 0) return 'Sin días fijos'
  if (planned.length === 7) return 'Todos los días'
  return planned.map((weekday) => weekday.short).join(', ')
}

/** "4 × 8-10, 40 kg, descanso 90 s": what to do in one exercise, without its name or notes. */
export function exerciseDetail(exercise: Exercise): string {
  const parts: string[] = []
  if (exercise.sets && exercise.reps) parts.push(`${exercise.sets} × ${exercise.reps}`)
  else if (exercise.sets) parts.push(exercise.sets === 1 ? '1 serie' : `${exercise.sets} series`)
  else if (exercise.reps) parts.push(exercise.reps)
  if (exercise.load) parts.push(exercise.load)
  if (exercise.rest_seconds) parts.push(`descanso ${exercise.rest_seconds} s`)
  return parts.join(', ')
}

/** An exercise while it is being edited: numbers as the text in their inputs. */
export type ExerciseDraft = {
  /** Identifies the row while it moves; exercises have no id of their own. */
  key: number
  name: string
  sets: string
  reps: string
  load: string
  rest: string
  notes: string
}

export function toDraft(exercise: Exercise, key: number): ExerciseDraft {
  return {
    key,
    name: exercise.name,
    sets: String(exercise.sets ?? ''),
    reps: exercise.reps,
    load: exercise.load,
    rest: String(exercise.rest_seconds ?? ''),
    notes: exercise.notes,
  }
}

export function emptyDraft(key: number): ExerciseDraft {
  return { key, name: '', sets: '', reps: '', load: '', rest: '', notes: '' }
}

function optionalInt(text: string): number | null {
  return text.trim() === '' ? null : Number(text)
}

export function fromDraft(draft: ExerciseDraft): Exercise {
  return {
    name: draft.name.trim(),
    sets: optionalInt(draft.sets),
    reps: draft.reps.trim(),
    load: draft.load.trim(),
    rest_seconds: optionalInt(draft.rest),
    notes: draft.notes.trim(),
  }
}

/** The list with the item at `index` moved `by` places; unchanged when it would leave the list. */
export function moved<T>(items: readonly T[], index: number, by: number): T[] {
  const target = index + by
  const copy = [...items]
  if (index < 0 || index >= copy.length || target < 0 || target >= copy.length) return copy
  const [item] = copy.splice(index, 1)
  copy.splice(target, 0, item as T)
  return copy
}

/** Where a new routine goes: after the existing ones. */
export function nextPosition(routines: readonly Pick<Routine, 'position'>[]): number {
  return routines.reduce((next, routine) => Math.max(next, routine.position + 1), 0)
}
