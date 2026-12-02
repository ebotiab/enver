// External calendars in the agenda: what tells their events apart, and what is said when one
// cannot be read.

/** An event in a list of days: one's own (with an id) or an external calendar's (read-only). */
type Listed = {
  id: number | null
  external?: { calendar_id: number; calendar_name: string } | null
}

/** Whether an event is one's own, to open and change; an external one only changes where it lives. */
export function isOwn<T extends Listed>(event: T): event is T & { id: number; external?: null } {
  return event.id !== null && !event.external
}

/** «A», «A» y «B», «A», «B» y «C». */
function names(list: string[]): string {
  const quoted = list.map((name) => `«${name}»`)
  return quoted.length > 1 ? `${quoted.slice(0, -1).join(', ')} y ${quoted.at(-1)}` : quoted[0]!
}

/** What the agenda says when some external calendars cannot be read; null when all can. */
export function unavailableNotice(calendars: { name: string }[]): string | null {
  if (calendars.length === 0) return null
  const list = names(calendars.map((calendar) => calendar.name))
  return calendars.length === 1
    ? `No se ha podido leer el calendario ${list}: sus citas no aparecen. Se volverá a intentar en un rato.`
    : `No se han podido leer los calendarios ${list}: sus citas no aparecen. Se volverá a intentar en un rato.`
}
