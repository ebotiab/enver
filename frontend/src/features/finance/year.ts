// The year in words: which year the URL asks for, each month's name, and a figure that may be
// missing. A missing figure (a month with no movements, nothing planned) stays empty: it is
// never shown as a zero.
import { formatMonthName } from '../../lib/dates'
import { formatMoney } from '../../lib/money'

const YEAR = /^\d{4}$/

/** The year a URL asks for (`?anio=YYYY`): the current one when absent or not a year. */
export function yearFromParam(param: string | null, current: number): number {
  if (param === null || !YEAR.test(param)) return current
  const year = Number(param)
  return year >= 1 ? year : current
}

/** "Enero": a month (`YYYY-MM`) as the heading of its row. */
export function monthName(month: string): string {
  const name = formatMonthName(month)
  return name.charAt(0).toUpperCase() + name.slice(1)
}

/** The amount, or null when there is nothing to show: the cell stays empty. */
export function figure(cents: number | null | undefined, currency: string): string | null {
  return cents == null ? null : formatMoney(cents, currency)
}
