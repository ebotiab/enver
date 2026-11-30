// Timers that count real time: they keep an end (a timestamp in ms) and compare it with the clock,
// so a phone that slept or a tab in the background still shows what is left.

/** Whole seconds left until `endsAt` (a timestamp in ms), never below zero. */
export function secondsLeft(endsAt: number, now: number): number {
  return Math.max(0, Math.ceil((endsAt - now) / 1000))
}

/** "5:00", "0:07", "1:05:00": what a timer shows. */
export function formatCountdown(seconds: number): string {
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const rest = String(seconds % 60).padStart(2, '0')
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`
}
