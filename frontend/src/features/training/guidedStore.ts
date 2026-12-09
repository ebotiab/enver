// The guided workout in progress, kept on the device (guided.ts has what it is). Each new field is
// optional and checked here, so that a session saved by an older version of the app is still read.
import type { GuidedSession, KeptSet } from './guided'

/** A workout left half done longer ago than this starts again from scratch. */
const FORGET_AFTER_MS = 12 * 3600_000

// Kept on the device, under the person and the routine. Storage may be missing or refuse (a
// private window): then the workout still works, it just does not survive a reload.

function key(userId: number, routineId: number): string {
  return `enver:entreno:${userId}:${routineId}`
}

/** The routines this person has a workout of kept on the device, whatever its state. */
export function keptRoutines(storage: Storage | null, userId: number): number[] {
  const prefix = key(userId, 0).slice(0, -1)
  const found: number[] = []
  try {
    for (let place = 0; place < (storage?.length ?? 0); place++) {
      const name = storage?.key(place) ?? ''
      const rest = name.startsWith(prefix) ? name.slice(prefix.length) : ''
      if (/^\d+$/.test(rest)) found.push(Number(rest))
    }
  } catch {
    // Storage refused: nothing is kept, as in a private window.
  }
  return found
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

function isCount(value: unknown): boolean {
  if (value === undefined) return true
  if (typeof value !== 'object' || value === null) return false
  const count = value as Record<string, unknown>
  return ['index', 'number', 'endsAt', 'seconds'].every((field) => typeof count[field] === 'number')
}

function isSession(value: unknown): value is Kept {
  if (typeof value !== 'object' || value === null) return false
  const session = value as Record<string, unknown>
  if (!isDetails(session.details)) return false
  if (!isCount(session.counting)) return false
  if (session.saveTried !== undefined && typeof session.saveTried !== 'boolean') return false
  if (session.saveKey !== undefined && typeof session.saveKey !== 'string') return false
  if (session.restSpan !== undefined && typeof session.restSpan !== 'number') return false
  if (session.restOnPhone !== undefined && typeof session.restOnPhone !== 'boolean') return false
  if (session.leftDuringRest !== undefined && typeof session.leftDuringRest !== 'number') {
    return false
  }
  if (session.restPhoneButton !== undefined && typeof session.restPhoneButton !== 'boolean') {
    return false
  }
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
