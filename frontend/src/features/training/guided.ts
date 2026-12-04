// Entreno guiado: one routine done exercise by exercise, with the rest between sets counted by the
// clock. The state of a workout in progress is plain data kept on the device, one entry per
// routine, so that a reload, leaving the screen or a phone that slept loses nothing, and starting
// or finishing one routine never touches another.
//
// Each set shows its reps and load, filled in with what was done last time (progress.ts,
// `lastTimeSets`). The session keeps only what is not that default: each field corrected (only that
// field, so a default that arrives later still fills the other), and what a set showed when it was
// ticked, so a set done keeps its numbers even if the default changes.
import type { Exercise, Workout, WorkoutSet } from '../../api/client'
import { secondsLeft } from '../../lib/countdown'
import { toSets, type ExerciseSets, type SetDraft } from './progress'

/** The rest after a set when the exercise does not say how long. */
export const DEFAULT_REST_SECONDS = 60

/** A workout left half done longer ago than this starts again from scratch. */
const FORGET_AFTER_MS = 12 * 3600_000

export type GuidedSession = {
  routineId: number
  /** The day it started: the day the workout is logged on. */
  day: string
  /** Timestamps in ms. */
  startedAt: number
  /** Set when the person says they are done: the real minutes run until then. */
  endedAt: number | null
  /** The exercise on screen, by its place in the routine. */
  current: number
  /** Sets ticked in each exercise, by its place in the routine. */
  done: number[]
  /** When the running rest ends; null when there is none. */
  restEndsAt: number | null
  /**
   * The whole running rest in seconds, as started and then made longer or shorter: what a full
   * ring is. Missing without a rest, and in older sessions.
   */
  restSpan?: number
  /**
   * The reps and load kept for each set, by exercise and set; a field missing (or a null set)
   * shows the default. Missing in a workout saved before sets had numbers.
   */
  entries: (KeptSet[] | null)[]
  /** Sets added beyond the plan, by exercise. Missing in a workout saved before they existed. */
  extra: number[]
  /**
   * What was chosen in the summary's details, so that a failed save, leaving or going back to
   * the workout loses none of it. Missing until something is chosen, and in older sessions.
   */
  details?: FinishDetails
  /**
   * Set when a save has been sent: from then on, whether it got there is asked before saving
   * again, so that an answer lost on the way never makes two workouts. Missing until then, and
   * in older sessions.
   */
  saveTried?: boolean
}

/** The details of the summary; a field missing is its default. */
export type FinishDetails = {
  status?: Workout['status']
  effort?: number | null
  pain?: number | null
  notes?: string
}

/** What is kept of one set: the fields that are not the default. */
type KeptSet = Partial<SetDraft> | null

const NO_SET: SetDraft = { reps: '', load: '' }

/** An exercise without sets is done once. */
export function setsOf(exercise: Exercise): number {
  return Math.max(1, exercise.sets ?? 1)
}

/** The sets of an exercise in this workout: the planned ones and those added. */
export function setsIn(session: GuidedSession, exercises: readonly Exercise[], index: number) {
  const exercise = exercises[index]
  return exercise ? setsOf(exercise) + (session.extra[index] ?? 0) : 0
}

export function startSession(routineId: number, day: string, now: number): GuidedSession {
  return {
    routineId,
    day,
    startedAt: now,
    endedAt: null,
    current: 0,
    done: [],
    restEndsAt: null,
    entries: [],
    extra: [],
  }
}

function doneIn(session: GuidedSession, index: number): number {
  return session.done[index] ?? 0
}

export function progress(
  session: GuidedSession,
  exercises: readonly Exercise[],
): { done: number; total: number } {
  return exercises.reduce(
    (sum, _, index) => ({
      done: sum.done + Math.min(doneIn(session, index), setsIn(session, exercises, index)),
      total: sum.total + setsIn(session, exercises, index),
    }),
    { done: 0, total: 0 },
  )
}

/** Where an exercise stands: every set ticked, some, or none. */
export type ExerciseState = 'done' | 'started' | 'pending'

export function exerciseState(
  session: GuidedSession,
  exercises: readonly Exercise[],
  index: number,
): ExerciseState {
  const done = Math.min(doneIn(session, index), setsIn(session, exercises, index))
  if (done > 0 && done >= setsIn(session, exercises, index)) return 'done'
  return done > 0 ? 'started' : 'pending'
}

/** The exercises with every set ticked. */
export function exercisesDone(session: GuidedSession, exercises: readonly Exercise[]): number {
  return exercises.filter((_, index) => exerciseState(session, exercises, index) === 'done').length
}

/** The time since the workout started (until it ended), in whole seconds. */
export function elapsed(session: GuidedSession, now: number): number {
  return Math.max(0, Math.floor(((session.endedAt ?? now) - session.startedAt) / 1000))
}

/**
 * The sets of an exercise as they show: what the session kept for each one, or else the default
 * (`defaults`, by set); a set beyond the defaults repeats the one before it.
 */
export function shownSets(
  session: GuidedSession,
  exercises: readonly Exercise[],
  index: number,
  defaults: readonly SetDraft[],
): SetDraft[] {
  const kept = session.entries[index] ?? []
  const shown: SetDraft[] = []
  for (let place = 0; place < setsIn(session, exercises, index); place++) {
    const base = defaults[place] ?? shown.at(-1) ?? NO_SET
    shown.push({ ...base, ...kept[place] })
  }
  return shown
}

function withEntries(
  session: GuidedSession,
  index: number,
  change: (kept: KeptSet[]) => KeptSet[],
): GuidedSession {
  const entries = Array.from(
    { length: Math.max(session.entries.length, index + 1) },
    (_, place) => session.entries[place] ?? null,
  )
  entries[index] = change([...(entries[index] ?? [])])
  return { ...session, entries }
}

/**
 * Tapping set `number` (1 is the first) of an exercise: an open set ticks it and the ones before
 * it and starts the rest; a set already ticked unticks it and the ones after it, and stops the
 * rest. No rest follows the last set of the routine. The sets ticked keep the numbers they show
 * (`shown`, when they are known), so that what is logged is what was seen.
 */
export function tickSet(
  session: GuidedSession,
  exercises: readonly Exercise[],
  index: number,
  number: number,
  now: number,
  shown?: readonly SetDraft[],
): GuidedSession {
  const exercise = exercises[index]
  if (!exercise) return session
  const ticking = number > doneIn(session, index)
  const count = ticking
    ? Math.min(number, setsIn(session, exercises, index))
    : Math.max(0, number - 1)
  const done = exercises.map((_, place) => (place === index ? count : doneIn(session, place)))
  const kept =
    ticking && shown
      ? withEntries(session, index, (entries) => {
          for (let place = 0; place < count; place++) {
            entries[place] = { ...shown[place], ...entries[place] }
          }
          return entries
        })
      : session
  const next = { ...kept, done }
  const finished = progress(next, exercises)
  const rest = ticking && finished.done < finished.total
  const seconds = exercise.rest_seconds ?? DEFAULT_REST_SECONDS
  const resting = rest && seconds > 0
  return {
    ...next,
    restEndsAt: resting ? now + seconds * 1000 : null,
    restSpan: resting ? seconds : undefined,
  }
}

/**
 * A set's reps or load corrected (`number`, 1 is the first). A new load also goes to the sets after
 * it that are not ticked yet: the weight usually stays for the rest of the exercise.
 */
export function editSet(
  session: GuidedSession,
  exercises: readonly Exercise[],
  index: number,
  number: number,
  change: Partial<SetDraft>,
  shown: readonly SetDraft[],
): GuidedSession {
  if (number < 1 || number > setsIn(session, exercises, index)) return session
  const done = doneIn(session, index)
  return withEntries(session, index, (entries) => {
    const at = number - 1
    entries[at] = { ...entries[at], ...change }
    if (change.load !== undefined) {
      for (let place = Math.max(number, done); place < shown.length; place++) {
        entries[place] = { ...entries[place], load: change.load }
      }
    }
    return entries
  })
}

/** One set more than planned, at the end of the exercise. */
export function addSet(session: GuidedSession, index: number): GuidedSession {
  const extra = Array.from(
    { length: Math.max(session.extra.length, index + 1) },
    (_, place) => session.extra[place] ?? 0,
  )
  extra[index] = (extra[index] ?? 0) + 1
  return { ...session, extra }
}

/** The sets ticked, exercise by exercise in the routine's order, with what they showed. */
export function doneSets(
  session: GuidedSession,
  exercises: readonly Exercise[],
  defaults: readonly (readonly SetDraft[])[],
): ExerciseSets[] {
  return exercises.flatMap((exercise, index) => {
    const count = Math.min(doneIn(session, index), setsIn(session, exercises, index))
    if (count === 0) return []
    const sets = shownSets(session, exercises, index, defaults[index] ?? []).slice(0, count)
    return [{ exercise: exercise.name, sets }]
  })
}

export function goTo(
  session: GuidedSession,
  exercises: readonly Exercise[],
  index: number,
): GuidedSession {
  if (index < 0 || index >= exercises.length) return session
  return { ...session, current: index }
}

/** Whole seconds of rest left. */
export function restLeft(session: GuidedSession, now: number): number {
  return session.restEndsAt === null ? 0 : secondsLeft(session.restEndsAt, now)
}

/** The session at `now`: a rest whose time is up is over, and `ended` says it just ended. */
export function advanceRest(
  session: GuidedSession,
  now: number,
): { session: GuidedSession; ended: boolean } {
  if (session.restEndsAt === null || restLeft(session, now) > 0) return { session, ended: false }
  return { session: { ...session, restEndsAt: null, restSpan: undefined }, ended: true }
}

export function skipRest(session: GuidedSession): GuidedSession {
  return { ...session, restEndsAt: null, restSpan: undefined }
}

export function finish(session: GuidedSession, now: number): GuidedSession {
  return { ...session, endedAt: session.endedAt ?? now, restEndsAt: null, restSpan: undefined }
}

/** The details changed, the rest kept. */
export function withDetails(session: GuidedSession, change: FinishDetails): GuidedSession {
  return { ...session, details: { ...session.details, ...change } }
}

/** Whether the workout lasted less than a minute: the summary says «<1 min», not "1 min", and so does the log. */
export function underAMinute(session: GuidedSession): boolean {
  return (session.endedAt ?? session.startedAt) - session.startedAt < 60_000
}

/** The real minutes from start to finish, at least one. */
export function workedMinutes(session: GuidedSession): number {
  const end = session.endedAt ?? session.startedAt
  return Math.max(1, Math.round((end - session.startedAt) / 60_000))
}

/** The most the API takes: a guided workout never sends what it would refuse. */
const MAX_REPS = 1000
const MAX_KG = 9999.99
const MAX_SETS = 300

/** A number as a guided set logs it: zero (or less) is nothing, like a field brought down by −. */
function logged(value: number | null, max: number, decimals: number): number | null {
  if (value === null || !(value > 0)) return null
  const factor = 10 ** decimals
  return Math.min(max, Math.round(value * factor) / factor)
}

/**
 * The sets of a guided workout as they are saved. Nothing typed in one can stop the save: "22," is
 * 22, "," is nothing, 0 is nothing, and a number beyond what the API takes is its maximum.
 */
export function loggedSets(exercises: readonly ExerciseSets[]): WorkoutSet[] {
  return toSets(exercises)
    .slice(0, MAX_SETS)
    .map((set) => ({
      ...set,
      reps: logged(set.reps ?? null, MAX_REPS, 0),
      load_kg: logged(set.load_kg ?? null, MAX_KG, 2),
    }))
}

/** The kilos moved: the load times the reps of every set that has both; 0 without any. */
export function movedKg(sets: readonly WorkoutSet[]): number {
  const total = sets.reduce((sum, set) => sum + (set.reps ?? 0) * (set.load_kg ?? 0), 0)
  return Math.round(total * 100) / 100
}

// Kept on the device, under the person and the routine. Storage may be missing or refuse (a
// private window): then the workout still works, it just does not survive a reload.

function key(userId: number, routineId: number): string {
  return `enver:entreno:${userId}:${routineId}`
}

/** The browser's storage, or null where there is none. */
export function deviceStorage(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

function isKeptSet(value: unknown): value is KeptSet {
  if (value === null) return true
  if (typeof value !== 'object') return false
  const draft = value as Record<string, unknown>
  const field = (field: unknown) => field === undefined || typeof field === 'string'
  return field(draft.reps) && field(draft.load)
}

/** What is kept on the device, in its shape of today or of before sets had numbers. */
type Kept = Omit<GuidedSession, 'entries' | 'extra'> & Partial<GuidedSession>

function isDetails(value: unknown): boolean {
  if (value === undefined) return true
  if (typeof value !== 'object' || value === null) return false
  const details = value as Record<string, unknown>
  const score = (field: unknown) =>
    field === undefined || field === null || (typeof field === 'number' && Number.isInteger(field))
  return (
    (details.status === undefined ||
      ['done', 'adapted', 'skipped'].includes(details.status as string)) &&
    score(details.effort) &&
    score(details.pain) &&
    (details.notes === undefined || typeof details.notes === 'string')
  )
}

function isSession(value: unknown): value is Kept {
  if (typeof value !== 'object' || value === null) return false
  const session = value as Record<string, unknown>
  if (!isDetails(session.details)) return false
  if (session.saveTried !== undefined && typeof session.saveTried !== 'boolean') return false
  if (session.restSpan !== undefined && typeof session.restSpan !== 'number') return false
  const entries = session.entries
  const extra = session.extra
  return (
    (entries === undefined ||
      (Array.isArray(entries) &&
        entries.every(
          (sets) => sets === null || (Array.isArray(sets) && sets.every(isKeptSet)),
        ))) &&
    (extra === undefined ||
      (Array.isArray(extra) && extra.every((count) => typeof count === 'number'))) &&
    typeof session.routineId === 'number' &&
    typeof session.day === 'string' &&
    typeof session.startedAt === 'number' &&
    (session.endedAt === null || typeof session.endedAt === 'number') &&
    typeof session.current === 'number' &&
    Array.isArray(session.done) &&
    session.done.every((count) => typeof count === 'number') &&
    (session.restEndsAt === null || typeof session.restEndsAt === 'number')
  )
}

export function loadSession(
  storage: Storage | null,
  userId: number,
  routineId: number,
  now: number,
): GuidedSession | null {
  try {
    const text = storage?.getItem(key(userId, routineId))
    if (!text) return null
    const value: unknown = JSON.parse(text)
    if (!isSession(value) || value.routineId !== routineId) return null
    if (now - value.startedAt > FORGET_AFTER_MS) return null
    return { ...value, entries: value.entries ?? [], extra: value.extra ?? [] }
  } catch {
    return null
  }
}

export function saveSession(storage: Storage | null, userId: number, session: GuidedSession) {
  try {
    storage?.setItem(key(userId, session.routineId), JSON.stringify(session))
  } catch {
    // Full or refused: the workout goes on, only a reload would lose it.
  }
}

export function clearSession(storage: Storage | null, userId: number, routineId: number) {
  try {
    storage?.removeItem(key(userId, routineId))
  } catch {
    // Nothing to do: an entry left behind is forgotten after a while anyway.
  }
}
