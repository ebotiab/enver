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

/**
 * A rest that ended this long ago, or longer, is not mentioned: not when the screen opens, and not
 * on a screen left open meanwhile, where "hace 3 h" would say nothing useful. An hour is also the
 * longest a rest can be made (rest.ts): past it, the last rest is no longer what the person does.
 */
const FORGET_REST_MS = 3600_000

/** A rest that is over: when it ended, and whether that was out of sight. */
export type RestEnd = { at: number; late: boolean }

/** Whether the word that a rest is over still shows: until an hour after it ended. */
export function restOverShown(end: RestEnd | null, now: number): end is RestEnd {
  return end !== null && now - end.at < FORGET_REST_MS
}

/** How long ago a rest ended, when that was out of sight; null when it was seen at once. */
export function restAgo(end: RestEnd, now: number): number | null {
  return end.late ? Math.max(0, now - end.at) : null
}

/**
 * The workout as the screen opens it: the one kept on the device, caught up with the clock, or a
 * new one. A rest that ran out while the screen was closed is simply over: nothing rings for it,
 * and the screen says how long ago, unless it was long ago. A set by time still counting goes on
 * with what was left of it; one whose time went by meanwhile stops, silent and not ticked, so
 * that the person ticks it (or does it again) by hand.
 */
export function reopen(
  kept: GuidedSession | null,
  routineId: number,
  day: string,
  now: number,
): { session: GuidedSession; restEnd: RestEnd | null } {
  if (!kept) return { session: startSession(routineId, day, now), restEnd: null }
  const counting = kept.counting && kept.counting.endsAt > now ? kept.counting : undefined
  const caught = { ...kept, leftDuringRest: undefined, counting }
  const { session, ended } = advanceRest(caught, now)
  const restEnd = { at: kept.restEndsAt ?? 0, late: true }
  return { session, restEnd: ended && restOverShown(restEnd, now) ? restEnd : null }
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
