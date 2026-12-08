// The way back to a guided workout: the app opened again (or reloaded) in the middle of a rest
// goes straight back to it, as when the person comes back from the Shortcuts app after the iPhone's
// timer (rest.ts); and a workout opened again catches up with the clock. Pure code: the screen
// reads the clock and the device and passes them in.
//
// The rules: only a rest still running brings the person back (a rest that is over, or a workout
// without one, opens nothing by itself); never a rest they left the screen in with «Salir»; and
// only once, when the app opens, so that moving between screens never pulls them back.
import { advanceRest, loadSession, saveSession, startSession, type GuidedSession } from './guided'
import { keptRoutines } from './guidedStore'

/** A rest that ended longer ago than this, found when the screen opens, is not mentioned. */
const FORGET_REST_MS = 3600_000

/** A rest that is over: when it ended, and whether that was out of sight. */
export type RestEnd = { at: number; late: boolean }

/** How long ago a rest ended, when that was out of sight; null when it was seen at once. */
export function restAgo(end: RestEnd, now: number): number | null {
  return end.late ? Math.max(0, now - end.at) : null
}

/**
 * The workout as the screen opens it: the one kept on the device, caught up with the clock, or a
 * new one. A rest that ran out while the screen was closed is simply over: nothing rings for it,
 * and the screen says how long ago, unless it was long ago.
 */
export function reopen(
  kept: GuidedSession | null,
  routineId: number,
  day: string,
  now: number,
): { session: GuidedSession; restEnd: RestEnd | null } {
  if (!kept) return { session: startSession(routineId, day, now), restEnd: null }
  const { session, ended } = advanceRest({ ...kept, leftDuringRest: undefined }, now)
  const at = kept.restEndsAt ?? 0
  return { session, restEnd: ended && now - at < FORGET_REST_MS ? { at, late: true } : null }
}

/** The workout as the person leaves the screen: the rest running, if any, is not come back to. */
export function leave(session: GuidedSession): GuidedSession {
  return session.restEndsAt === null ? session : { ...session, leftDuringRest: session.restEndsAt }
}

/** Whether opening the app now should bring the person back to this workout. */
export function bringsBack(session: GuidedSession, now: number): boolean {
  return (
    session.endedAt === null &&
    session.restEndsAt !== null &&
    session.restEndsAt > now &&
    session.leftDuringRest !== session.restEndsAt
  )
}

/** The routine whose rest is running on this device, to go back to; null for none. */
export function restToResume(storage: Storage | null, userId: number, now: number): number | null {
  let found: { routineId: number; endsAt: number } | null = null
  for (const routineId of keptRoutines(storage, userId)) {
    const session = loadSession(storage, userId, routineId, now)
    if (!session || !bringsBack(session, now)) continue
    const endsAt = session.restEndsAt ?? 0
    // Two rests at once cannot really run: the latest one is the one just started.
    if (!found || endsAt > found.endsAt) found = { routineId, endsAt }
  }
  return found?.routineId ?? null
}

/** The running rest of this routine no longer brings the person back (its routine is gone). */
export function forgetRest(
  storage: Storage | null,
  userId: number,
  routineId: number,
  now: number,
) {
  const session = loadSession(storage, userId, routineId, now)
  if (session && session.restEndsAt !== null) saveSession(storage, userId, leave(session))
}
