// The clocks of the guided workout beyond the rest itself (guided.ts): moving a running rest by a
// few seconds, saying how long ago one ended, the sets that are a time ("30 s", "1:30") and the
// iPhone's own timer, started through a shortcut of the Shortcuts app. Pure code: the screen reads
// the clock and the device and passes them in.
import { skipRest, type GuidedSession } from './guided'

/** What one tap of − or + moves a rest by. */
export const REST_STEP_SECONDS = 15

/** The longest a rest can be made with +: an hour. */
const MAX_REST_MS = 3600_000

/**
 * The rest moved by `seconds` (negative to shorten it): its end moves, so the clock keeps counting
 * it. A rest brought to zero or below is over (`ended`); without a rest, nothing changes.
 */
export function adjustRest(
  session: GuidedSession,
  seconds: number,
  now: number,
): { session: GuidedSession; ended: boolean } {
  if (session.restEndsAt === null) return { session, ended: false }
  const endsAt = Math.min(session.restEndsAt + seconds * 1000, now + MAX_REST_MS)
  if (endsAt <= now) return { session: skipRest(session), ended: true }
  // The whole rest moves as much as its end, never below what is left.
  const left = Math.ceil((endsAt - now) / 1000)
  const was = session.restSpan ?? Math.ceil((session.restEndsAt - now) / 1000)
  const restSpan = Math.max(left, was + seconds)
  return { session: { ...session, restEndsAt: endsAt, restSpan }, ended: false }
}

/**
 * A rest whose end is first seen this long after it, or later, ended out of sight and does not
 * ring: the page could not run meanwhile (an iPhone in another app, asleep), a beep on coming back
 * says nothing new, and the screen says how long ago instead.
 * The page's clock looks every second, so an end seen on time is well within it, also in a tab
 * behind whose timers keep running.
 */
export const RING_LATE_MS = 2500

/** "hace 40 s", "hace 2 min", "hace 1 h": how long ago, in as few letters as it goes. */
export function agoText(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  if (seconds < 60) return `hace ${seconds} s`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `hace ${minutes} min`
  return `hace ${Math.floor(minutes / 60)} h`
}

/** Words after the time, such as "por lado": letters only, never another number. */
const WORDS = String.raw`(?:\s+\p{L}[\p{L}\s]*)?`
const SECONDS = new RegExp(String.raw`^(\d{1,4})\s*(?:s|seg|segs|segundos?|")${WORDS}$`, 'u')
const MINUTES = new RegExp(
  String.raw`^(\d{1,3}(?:[.,]\d+)?)\s*(?:m|min|mins|minutos?|')${WORDS}$`,
  'u',
)
const BOTH = new RegExp(
  String.raw`^(\d{1,3})\s*(?:m|min|mins|minutos?|')\s*(\d{1,2})\s*(?:s|seg|segs|segundos?|")?${WORDS}$`,
  'u',
)
const CLOCK = new RegExp(String.raw`^(\d{1,3}):([0-5]\d)${WORDS}$`, 'u')

/**
 * The seconds a set lasts when the plan's reps are a time: "30 s", "45s", "1 min", "1,5 min",
 * "1:30", "1 min 30 s", also followed by words ("30 s por lado"). A count ("8-10", "12"), a
 * range of times or anything else is not one.
 */
export function timedSeconds(reps: string): number | null {
  const text = reps.trim().toLowerCase()
  let seconds: number | null = null
  let match: RegExpExecArray | null
  if ((match = SECONDS.exec(text))) seconds = Number(match[1])
  else if ((match = MINUTES.exec(text)))
    seconds = Math.round(Number(match[1]!.replace(',', '.')) * 60)
  else if ((match = BOTH.exec(text))) seconds = Number(match[1]) * 60 + Number(match[2])
  else if ((match = CLOCK.exec(text))) seconds = Number(match[1]) * 60 + Number(match[2])
  return seconds !== null && seconds > 0 && seconds <= 3600 ? seconds : null
}

/** What the screen needs to know of the browser to tell an iPhone or an iPad. */
type Browser = { userAgent: string; platform?: string; maxTouchPoints?: number }

/** An iPhone or an iPad: an iPad says it is a Mac, but a Mac has no touch screen. */
export function isAppleTouch(browser: Browser): boolean {
  if (/iPhone|iPad|iPod/u.test(browser.userAgent)) return true
  const mac = /Macintosh/u.test(browser.userAgent) || browser.platform === 'MacIntel'
  return mac && (browser.maxTouchPoints ?? 0) > 1
}

/** The address that runs a shortcut of the Shortcuts app with the seconds as its input. */
export function shortcutUrl(name: string, seconds: number): string {
  return `shortcuts://run-shortcut?name=${encodeURIComponent(name)}&input=text&text=${Math.max(0, Math.round(seconds))}`
}

// The iPhone's timer is a setting of the device, not of the account: it depends on the phone (its
// Shortcuts app, the shortcut made there), so it is kept in the browser's storage, next to the
// workout in progress, and never sent anywhere.

export const DEFAULT_SHORTCUT = 'Descanso Enver'

export type PhoneTimer = { on: boolean; name: string }

const PHONE_TIMER_KEY = 'enver:temporizador-iphone'

export function loadPhoneTimer(storage: Storage | null): PhoneTimer {
  try {
    const value: unknown = JSON.parse(storage?.getItem(PHONE_TIMER_KEY) ?? 'null')
    if (typeof value === 'object' && value !== null) {
      const kept = value as Record<string, unknown>
      return {
        on: kept.on === true,
        name: typeof kept.name === 'string' ? kept.name : DEFAULT_SHORTCUT,
      }
    }
  } catch {
    // Unreadable or refused: the setting is off.
  }
  return { on: false, name: DEFAULT_SHORTCUT }
}

export function savePhoneTimer(storage: Storage | null, timer: PhoneTimer) {
  try {
    storage?.setItem(PHONE_TIMER_KEY, JSON.stringify(timer))
  } catch {
    // Full or refused: the setting lasts until the page is closed.
  }
}

/** The shortcut's name as it is run: what was typed, or the default when it was left empty. */
export function shortcutName(timer: PhoneTimer): string {
  return timer.name.trim() || DEFAULT_SHORTCUT
}

/**
 * The seconds to start the iPhone's timer with, from a tap during a rest: what is left of it, in
 * whole seconds. Null when there is no rest, it is already on the phone (the tap that ticked the
 * set started it, or this one did before) or less than a second is left.
 */
export function phoneRestSeconds(session: GuidedSession, now: number): number | null {
  if (session.restEndsAt === null || session.restOnPhone === true) return null
  const left = Math.ceil((session.restEndsAt - now) / 1000)
  return left >= 1 ? left : null
}

/** The rest marked as started on the iPhone's timer too; `button` when from the rest's button. */
export function onPhone(session: GuidedSession, button = false): GuidedSession {
  if (session.restEndsAt === null) return session
  return { ...session, restOnPhone: true, ...(button && { restPhoneButton: true }) }
}

/**
 * The rest's button for the iPhone's timer: offered while it can still be started, then done in
 * the same place until the rest ends, so that nothing moves under the thumb within a rest. None in
 * a rest the tick already started on the phone.
 */
export function phoneSlot(session: GuidedSession, now: number): 'offer' | 'done' | null {
  if (session.restEndsAt === null) return null
  if (session.restPhoneButton === true) return 'done'
  return phoneRestSeconds(session, now) === null ? null : 'offer'
}
