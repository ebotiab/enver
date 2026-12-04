// Dates as the API speaks them: a day is the string `YYYY-MM-DD`, a month `YYYY-MM`, a time
// `HH:MM[:SS]`. Days are calendar days where the person is, so nothing here goes through UTC.

const LOCALE = 'es-ES'

/** The calendar day of a Date in the browser's time zone. */
export function toIso(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

/** Noon of that day: adding days from noon never lands on the wrong side of a clock change. */
export function fromIso(iso: string): Date {
  const [year = 1970, month = 1, day = 1] = iso.split('-').map(Number)
  return new Date(year, month - 1, day, 12)
}

export function today(): string {
  return toIso(new Date())
}

export function addDays(iso: string, days: number): string {
  const date = fromIso(iso)
  date.setDate(date.getDate() + days)
  return toIso(date)
}

/** ISO weekday: 1 Monday … 7 Sunday. */
export function isoWeekday(iso: string): number {
  return fromIso(iso).getDay() || 7
}

export function mondayOf(iso: string): string {
  return addDays(iso, 1 - isoWeekday(iso))
}

/** The seven days of the week that starts on `monday`. */
export function weekDays(monday: string): string[] {
  return Array.from({ length: 7 }, (_, index) => addDays(monday, index))
}

/**
 * The weeks a calendar draws for a month (`YYYY-MM`): from the Monday on or before the 1st to the
 * Sunday on or after its last day, so each week has seven days and some belong to the months
 * around it.
 */
export function monthGrid(month: string): string[][] {
  const last = addDays(`${addMonths(month, 1)}-01`, -1)
  const weeks: string[][] = []
  for (let monday = mondayOf(`${month}-01`); monday <= last; monday = addDays(monday, 7)) {
    weeks.push(weekDays(monday))
  }
  return weeks
}

/** A day (`YYYY-MM-DD`) that exists, or null: "2026-02-31" has the shape and is no day. */
export function parseDay(text: string | null): string | null {
  if (text === null || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return null
  return toIso(fromIso(text)) === text ? text : null
}

export function monthOf(iso: string): string {
  return iso.slice(0, 7)
}

export function addMonths(month: string, months: number): string {
  const [year = 1970, number = 1] = month.split('-').map(Number)
  const date = new Date(year, number - 1 + months, 1, 12)
  return toIso(date).slice(0, 7)
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** "Lunes, 30 de noviembre". */
export function formatLongDay(iso: string): string {
  return capitalize(
    fromIso(iso).toLocaleDateString(LOCALE, { weekday: 'long', day: 'numeric', month: 'long' }),
  )
}

/** "lun 30 nov". */
export function formatShortDay(iso: string): string {
  return fromIso(iso)
    .toLocaleDateString(LOCALE, { weekday: 'short', day: 'numeric', month: 'short' })
    .replace(',', '')
}

/** "30 nov" (with the year when it is not `reference`'s). */
export function formatDayMonth(iso: string, reference: string = today()): string {
  const sameYear = iso.slice(0, 4) === reference.slice(0, 4)
  return fromIso(iso).toLocaleDateString(LOCALE, {
    day: 'numeric',
    month: 'short',
    year: sameYear ? undefined : 'numeric',
  })
}

/** "23": the day of the month alone. */
export function formatDayNumber(iso: string): string {
  return String(fromIso(iso).getDate())
}

/** "Lunes". */
export function formatWeekday(iso: string): string {
  return capitalize(fromIso(iso).toLocaleDateString(LOCALE, { weekday: 'long' }))
}

/** "Noviembre de 2026". */
export function formatMonth(month: string): string {
  return capitalize(
    fromIso(`${month}-01`).toLocaleDateString(LOCALE, { month: 'long', year: 'numeric' }),
  )
}

/** "marzo": the name of a month (`YYYY-MM`) alone, as it goes inside a sentence. */
export function formatMonthName(month: string): string {
  return fromIso(`${month}-01`).toLocaleDateString(LOCALE, { month: 'long' })
}

/** "Hoy", "Mañana", "Ayer", or the short day. */
export function formatRelativeDay(iso: string, reference: string = today()): string {
  if (iso === reference) return 'Hoy'
  if (iso === addDays(reference, 1)) return 'Mañana'
  if (iso === addDays(reference, -1)) return 'Ayer'
  return formatShortDay(iso)
}

/** "30 nov 2026, 3:05": an instant (an ISO timestamp) where the person is. */
export function formatMoment(timestamp: string, timeZone?: string | null): string {
  return new Date(timestamp).toLocaleString(LOCALE, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: timeZone ?? undefined,
  })
}

/** "18:05": the time of an instant (an ISO timestamp or ms) where the person is. */
export function formatClock(instant: string | number, timeZone?: string | null): string {
  return new Date(instant).toLocaleTimeString(LOCALE, {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: timeZone ?? undefined,
  })
}

/** "18:05 – 18:51": from one instant to another, where the person is; "18:05" within a minute. */
export function formatSpan(
  start: string | number,
  end: string | number,
  timeZone?: string | null,
): string {
  const from = formatClock(start, timeZone)
  const to = formatClock(end, timeZone)
  return from === to ? from : `${from} – ${to}`
}

/** "14:00" from the API's "14:00:00". */
export function formatTime(time: string): string {
  return time.slice(0, 5)
}

/** "Semana del 30 nov al 6 dic". */
export function formatWeek(monday: string): string {
  return `Semana del ${formatDayMonth(monday)} al ${formatDayMonth(addDays(monday, 6))}`
}

/** What a duration of less than a minute reads, wherever one is shown. */
export const UNDER_A_MINUTE = '<1 min'

/** "45 min", "1 h", "2 h 5 min": minutes as they are read, in hours past the hour. */
export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest ? `${hours} h ${rest} min` : `${hours} h`
}
