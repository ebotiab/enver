// The days of the week as the API speaks them: ISO, 1 Monday … 7 Sunday.

/** ISO weekdays in order, with the short name people use on a calendar and the full one. */
export const WEEKDAYS = [
  { value: 1, short: 'L', name: 'Lunes' },
  { value: 2, short: 'M', name: 'Martes' },
  { value: 3, short: 'X', name: 'Miércoles' },
  { value: 4, short: 'J', name: 'Jueves' },
  { value: 5, short: 'V', name: 'Viernes' },
  { value: 6, short: 'S', name: 'Sábado' },
  { value: 7, short: 'D', name: 'Domingo' },
] as const

/** "L, X, V". */
export function weekdaysLabel(weekdays: readonly number[] | undefined): string {
  const planned = WEEKDAYS.filter((weekday) => weekdays?.includes(weekday.value))
  if (planned.length === 0) return 'Sin días fijos'
  if (planned.length === 7) return 'Todos los días'
  return planned.map((weekday) => weekday.short).join(', ')
}
