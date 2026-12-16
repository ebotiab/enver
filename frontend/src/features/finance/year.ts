// The year in words: which year the URL asks for, each month's name, and a figure that may be
// missing. A missing figure (a month with no movements, nothing planned) stays empty: it is
// never shown as a zero.
import type { YearSummary } from '../../api/client'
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

type Month = YearSummary['months'][number]

/** What a month (or a year) kept: what came in minus what was spent. Null without movements. */
export function saved(figures: Pick<Month, 'income_cents' | 'spent_cents'>): number | null {
  if (figures.income_cents == null && figures.spent_cents == null) return null
  return (figures.income_cents ?? 0) - (figures.spent_cents ?? 0)
}

export type ChartMonth = {
  month: string
  /** "ene", "feb"… under its bars. */
  label: string
  /** Null in a month without movements: it draws nothing, not a bar of zero. */
  income: number | null
  spent: number | null
  saved: number | null
}

/** The twelve months as the chart draws them. */
export function chartMonths(months: readonly Month[]): ChartMonth[] {
  return months.map((month) => ({
    month: month.month,
    label: formatMonthName(month.month).slice(0, 3),
    income: month.income_cents ?? null,
    spent: month.spent_cents ?? null,
    saved: saved(month),
  }))
}

/** The chart in words, month by month, for whoever cannot see it. Months without data are left out. */
export function chartLabel(months: readonly ChartMonth[], currency: string): string {
  const parts = months
    .filter((month) => month.saved !== null)
    .map(
      (month) =>
        `${formatMonthName(month.month)}: ingresado ${formatMoney(month.income ?? 0, currency)}, ` +
        `gastado ${formatMoney(month.spent ?? 0, currency)}, ` +
        `ahorro ${formatMoney(month.saved ?? 0, currency)}`,
    )
  return `Ingresos, gastos y ahorro de cada mes. ${parts.join('. ')}`
}

type Filed = NonNullable<YearSummary['income']>[number]

/** Each category's part of the list's total, in whole percent, in the order given. */
export function yearShares(filed: readonly Filed[]): (Filed & { percent: number })[] {
  const total = filed.reduce((sum, each) => sum + each.cents, 0)
  return filed.map((each) => ({
    ...each,
    percent: total > 0 ? Math.round((each.cents / total) * 100) : 0,
  }))
}
