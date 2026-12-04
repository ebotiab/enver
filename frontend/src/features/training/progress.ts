// The sets of a workout while they are written down, and how an exercise's history reads.
import type { Exercise, ExerciseProgress, WorkoutSet } from '../../api/client'
import { formatDayMonth } from '../../lib/dates'

type LastSession = NonNullable<ExerciseProgress['last']>
type SetDone = LastSession['sets'][number]

/** One set while it is edited: numbers as the text in their inputs. */
export type SetDraft = { reps: string; load: string }

/** The sets of one exercise in the form. */
export type ExerciseSets = { exercise: string; sets: SetDraft[] }

/** The reps a plan asks for, when it is a count: "10", "8-10", "10 por pierna"; not "30 s". */
export function plannedReps(text: string): number | null {
  const match = /^\s*(\d+)(?:\s*[-–]\s*\d+)?(?:\s*(?:reps?|repeticiones|por \p{L}+))?\s*$/iu.exec(
    text,
  )
  return match ? Number(match[1]) : null
}

/** The load a plan asks for, when it is in kilos: "40 kg", "22,5"; not "RPE 8" or "banda roja". */
export function plannedKg(text: string): number | null {
  const match = /^\s*(\d+(?:[.,]\d+)?)\s*(?:kg|kilos?)?\s*$/i.exec(text)
  return match ? Number((match[1] as string).replace(',', '.')) : null
}

function asText(value: number | null | undefined): string {
  return value == null ? '' : String(value)
}

/**
 * The sets to start from: as many as planned, with the planned reps. The load is the last
 * session's, set by set (its last set for any beyond), and never a higher one; without a last
 * session, the planned load.
 */
export function startingSets(exercise: Exercise, last: ExerciseProgress['last']): SetDraft[] {
  const done = last?.sets ?? []
  const count = exercise.sets ?? Math.max(done.length, 1)
  const reps = plannedReps(exercise.reps)
  const load = plannedKg(exercise.load)
  return Array.from({ length: count }, (_, index) => {
    const previous = done[Math.min(index, done.length - 1)]
    return {
      reps: asText(reps ?? previous?.reps),
      load: asText(last ? previous?.load_kg : load),
    }
  })
}

/** A number as it is read and typed here, with a decimal comma: "42,5". */
export function editable(value: number | null | undefined): string {
  return value == null ? '' : String(value).replace('.', ',')
}

/** The number in a field, with a decimal comma or point; null when it is empty or not a number. */
export function readNumber(text: string): number | null {
  const trimmed = text.trim().replace(',', '.')
  if (trimmed === '') return null
  const value = Number(trimmed)
  return Number.isFinite(value) ? value : null
}

/**
 * The sets a guided workout starts from, `count` of them: what was done the last time, set by set
 * (its last set for any beyond), reps and load alike; without a last session, what the plan says
 * when it is a number ("8-10", "40 kg"); without that, nothing. The load is never higher than the
 * last session's: nothing raises a weight by itself.
 */
export function lastTimeSets(
  exercise: Exercise,
  last: ExerciseProgress['last'],
  count: number,
): SetDraft[] {
  const done = last?.sets ?? []
  const reps = plannedReps(exercise.reps)
  const load = plannedKg(exercise.load)
  return Array.from({ length: count }, (_, index) => {
    if (!last) return { reps: editable(reps), load: editable(load) }
    const previous = done[Math.min(index, done.length - 1)]
    return { reps: editable(previous?.reps ?? reps), load: editable(previous?.load_kg) }
  })
}

/**
 * A field moved by one tap of − or +: from empty, + starts at the step; brought down to zero or
 * below, it is empty again, which is saved as nothing, never as zero.
 */
export function stepped(text: string, by: number): string {
  const value = readNumber(text)
  if (value === null) return by > 0 ? editable(by) : ''
  const next = Math.round((value + by) * 100) / 100
  return next > 0 ? editable(next) : ''
}

/** What a reps field keeps of what is typed: a whole number of up to four digits. */
export function cleanReps(text: string): string {
  return text.replace(/\D/g, '').slice(0, 4)
}

/**
 * What a kilos field keeps of what is typed: up to four digits, one decimal separator (the first
 * one typed, comma or point) and up to two decimals. Never something that is not a number.
 */
export function cleanKg(text: string): string {
  const kept = text.replace(/[^\d.,]/g, '')
  const at = kept.search(/[.,]/)
  if (at === -1) return kept.slice(0, 4)
  const whole = kept.slice(0, at).slice(0, 4) || '0'
  const decimals = kept
    .slice(at + 1)
    .replace(/[.,]/g, '')
    .slice(0, 2)
  return `${whole}${kept[at]}${decimals}`
}

/** The heaviest load in an exercise's history, or null without one. */
export function bestLoad(history: ExerciseProgress['history']): number | null {
  return history.length ? Math.max(...history.map((point) => point.load_kg)) : null
}

/** The heaviest load in an exercise's history and the first day it was lifted, or null. */
export function bestMark(
  history: ExerciseProgress['history'],
): { load_kg: number; day: string } | null {
  let best: { load_kg: number; day: string } | null = null
  for (const point of history) {
    if (best === null || point.load_kg > best.load_kg)
      best = { load_kg: point.load_kg, day: point.day }
  }
  return best
}

/** Whether a set's load beats every load in the history: a new best. */
export function isBest(load: string, best: number | null): boolean {
  const value = readNumber(load)
  return best !== null && value !== null && value > best
}

/** The sets of a routine's exercises, to start writing them down. */
export function startingExercises(
  exercises: readonly Exercise[],
  progress: readonly ExerciseProgress[],
): ExerciseSets[] {
  return exercises.map((exercise, index) => ({
    exercise: exercise.name,
    sets: startingSets(exercise, progress[index]?.last ?? null),
  }))
}

/** A workout's sets grouped by exercise, in the order they were done. */
export function exercisesOf(sets: readonly WorkoutSet[]): ExerciseSets[] {
  const groups: ExerciseSets[] = []
  for (const set of sets) {
    const draft = { reps: asText(set.reps), load: asText(set.load_kg) }
    const group = groups.at(-1)
    if (group?.exercise === set.exercise) group.sets.push(draft)
    else groups.push({ exercise: set.exercise, sets: [draft] })
  }
  return groups
}

/** The form's sets as the API takes them, in order. */
export function toSets(exercises: readonly ExerciseSets[]): WorkoutSet[] {
  return exercises.flatMap(({ exercise, sets }) =>
    sets.map((set) => ({
      exercise,
      reps: readNumber(set.reps),
      load_kg: readNumber(set.load),
    })),
  )
}

const KG = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2, useGrouping: 'always' })

/** "42,5 kg". */
export function formatKg(value: number): string {
  return `${KG.format(value)} kg`
}

function describe(set: SetDone): string {
  const reps = set.reps == null ? null : set.reps === 1 ? '1 rep' : `${set.reps} reps`
  if (reps && set.load_kg != null) return `${reps} con ${formatKg(set.load_kg)}`
  if (reps) return reps
  if (set.load_kg != null) return formatKg(set.load_kg)
  return ''
}

/** "4 × 10 reps con 40 kg", "10 reps con 42,5 kg, 2 × 8 reps con 40 kg", "3 series". */
export function setsSummary(sets: readonly SetDone[]): string {
  const groups: { what: string; count: number }[] = []
  for (const set of sets) {
    const what = describe(set)
    const group = groups.at(-1)
    if (group?.what === what) group.count += 1
    else groups.push({ what, count: 1 })
  }
  return groups
    .map(({ what, count }) => {
      if (what === '') return count === 1 ? '1 serie' : `${count} series`
      return count === 1 ? what : `${count} × ${what}`
    })
    .join(', ')
}

/** "10 × 37,5 kg", "12 reps", "20 kg" or "": one set of a session, as short as it goes. */
export function setLabel(set: SetDone): string {
  if (set.reps != null && set.load_kg != null) return `${set.reps} × ${formatKg(set.load_kg)}`
  if (set.reps != null) return set.reps === 1 ? '1 rep' : `${set.reps} reps`
  if (set.load_kg != null) return formatKg(set.load_kg)
  return ''
}

/** "Última vez, 27 nov: 4 × 10 reps con 40 kg". */
export function lastSessionLabel(last: LastSession, reference?: string): string {
  return `Última vez, ${formatDayMonth(last.day, reference)}: ${setsSummary(last.sets)}`
}

/** "27 nov · 40 kg": the day of the last session and its heaviest load, in a few words. */
export function lastSessionShort(last: LastSession, reference?: string): string {
  const loads = last.sets.flatMap((set) => (set.load_kg == null ? [] : [set.load_kg]))
  const day = formatDayMonth(last.day, reference)
  return loads.length ? `${day} · ${formatKg(Math.max(...loads))}` : day
}

/** The points of the load chart, oldest first. */
export function loadPoints(
  history: ExerciseProgress['history'],
  reference?: string,
): { label: string; value: number }[] {
  return history.map((point) => ({
    label: formatDayMonth(point.day, reference),
    value: point.load_kg,
  }))
}
