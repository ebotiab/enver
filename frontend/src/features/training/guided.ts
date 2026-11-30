// Entreno guiado: one routine done exercise by exercise, with the rest between sets counted by the
// clock. The state of a workout in progress is plain data kept on the device, one entry per
// routine, so that a reload, leaving the screen or a phone that slept loses nothing, and starting
// or finishing one routine never touches another.
import type { Exercise } from '../../api/client'
import { secondsLeft } from '../../lib/countdown'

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
}

/** An exercise without sets is done once. */
export function setsOf(exercise: Exercise): number {
  return Math.max(1, exercise.sets ?? 1)
}

export function startSession(routineId: number, day: string, now: number): GuidedSession {
  return { routineId, day, startedAt: now, endedAt: null, current: 0, done: [], restEndsAt: null }
}

function doneIn(session: GuidedSession, index: number): number {
  return session.done[index] ?? 0
}

export function progress(
  session: GuidedSession,
  exercises: readonly Exercise[],
): { done: number; total: number } {
  return exercises.reduce(
    (sum, exercise, index) => ({
      done: sum.done + Math.min(doneIn(session, index), setsOf(exercise)),
      total: sum.total + setsOf(exercise),
    }),
    { done: 0, total: 0 },
  )
}

/**
 * Tapping set `number` (1 is the first) of an exercise: an open set ticks it and the ones before
 * it and starts the rest; a set already ticked unticks it and the ones after it, and stops the
 * rest. No rest follows the last set of the routine.
 */
export function tickSet(
  session: GuidedSession,
  exercises: readonly Exercise[],
  index: number,
  number: number,
  now: number,
): GuidedSession {
  const exercise = exercises[index]
  if (!exercise) return session
  const ticking = number > doneIn(session, index)
  const count = ticking ? Math.min(number, setsOf(exercise)) : Math.max(0, number - 1)
  const done = exercises.map((_, place) => (place === index ? count : doneIn(session, place)))
  const next = { ...session, done }
  const finished = progress(next, exercises)
  const rest = ticking && finished.done < finished.total
  const seconds = exercise.rest_seconds ?? DEFAULT_REST_SECONDS
  return { ...next, restEndsAt: rest && seconds > 0 ? now + seconds * 1000 : null }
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
  return { session: { ...session, restEndsAt: null }, ended: true }
}

export function skipRest(session: GuidedSession): GuidedSession {
  return { ...session, restEndsAt: null }
}

export function finish(session: GuidedSession, now: number): GuidedSession {
  return { ...session, endedAt: session.endedAt ?? now, restEndsAt: null }
}

/** The real minutes from start to finish, at least one. */
export function workedMinutes(session: GuidedSession): number {
  const end = session.endedAt ?? session.startedAt
  return Math.max(1, Math.round((end - session.startedAt) / 60_000))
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

function isSession(value: unknown): value is GuidedSession {
  if (typeof value !== 'object' || value === null) return false
  const session = value as Record<string, unknown>
  return (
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
    return value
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
