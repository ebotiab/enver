// How a routine reads in the list, and the routine form's state turned into what the API takes.
import type { Exercise, Routine } from '../../api/client'

export { moved } from '../../lib/list'
export { WEEKDAYS, weekdaysLabel } from '../../lib/weekdays'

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

/** What one figure of an exercise is: how many, how heavy or how long to rest. */
export type FigureKind = 'sets' | 'load' | 'rest'

/** "4 × 8-10", "40 kg", "90 s": the numbers of one exercise, each on its own, without words. */
export function exerciseFigures(exercise: Exercise): { kind: FigureKind; text: string }[] {
  const figures: { kind: FigureKind; text: string }[] = []
  const reps = exercise.reps.trim()
  if (exercise.sets && reps) figures.push({ kind: 'sets', text: `${exercise.sets} × ${reps}` })
  else if (exercise.sets) {
    figures.push({
      kind: 'sets',
      text: exercise.sets === 1 ? '1 serie' : `${exercise.sets} series`,
    })
  } else if (reps) figures.push({ kind: 'sets', text: reps })
  const load = exercise.load.trim()
  if (load) figures.push({ kind: 'load', text: load })
  if (exercise.rest_seconds) figures.push({ kind: 'rest', text: `${exercise.rest_seconds} s` })
  return figures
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
  /** The exercise of the catalog it is linked to: kept as it was, so editing never unlinks it. */
  catalogId: string | null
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
    catalogId: exercise.catalog_id ?? null,
  }
}

export function emptyDraft(key: number): ExerciseDraft {
  return { key, name: '', sets: '', reps: '', load: '', rest: '', notes: '', catalogId: null }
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
    catalog_id: draft.catalogId,
  }
}

/** Where a new routine goes: after the existing ones. */
export function nextPosition(routines: readonly Pick<Routine, 'position'>[]): number {
  return routines.reduce((next, routine) => Math.max(next, routine.position + 1), 0)
}
