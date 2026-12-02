// Which events fall on which day, for the week and the month of the agenda.
import { formatLongDay } from '../../lib/dates'

type Dated = { starts_on: string; ends_on?: string | null }

/** Whether an event is on `day`: an event of several days is on each of them. */
export function isOn(event: Dated, day: string): boolean {
  return event.starts_on <= day && (event.ends_on ?? event.starts_on) >= day
}

/** The events of each day of `days`, in the order they came; days without any are left out. */
export function eventsByDay<T extends Dated>(events: T[], days: string[]): Map<string, T[]> {
  const byDay = new Map<string, T[]>()
  for (const day of days) {
    const on = events.filter((event) => isOn(event, day))
    if (on.length > 0) byDay.set(day, on)
  }
  return byDay
}

/** What a day of the month says to a screen reader: "Martes, 1 de diciembre: 2 citas". */
export function dayLabel(day: string, count: number): string {
  if (count === 0) return formatLongDay(day)
  return `${formatLongDay(day)}: ${count} ${count === 1 ? 'cita' : 'citas'}`
}

/**
 * What tells events apart in a list: an occurrence of a repeating event carries the series' id,
 * so the day it falls on in the series goes with it (a moved one can share a day with another).
 * An external calendar's event has no id: its calendar and its own uid tell it apart.
 */
export function eventKey(event: {
  id: number | null
  occurs_on?: string | null
  external?: { calendar_id: number; uid: string } | null
}): string {
  if (event.external) return `external:${event.external.calendar_id}:${event.external.uid}`
  return event.occurs_on ? `${event.id}:${event.occurs_on}` : String(event.id)
}
