// Fixed expenses and subscriptions in words: how often each one falls due, from when and until
// when. Which months it falls in is the API's rule (`planning.py`); here it is only said.
import type { FixedExpense } from '../../api/client'
import { formatMonth, formatMonthName } from '../../lib/dates'

type Recurrence = Pick<FixedExpense, 'frequency' | 'start_month' | 'end_month'>

/** Whether it falls in one month only: it ends before it would come round again. */
function once({ frequency, start_month: start, end_month: end }: Recurrence): boolean {
  if (end == null) return false
  if (frequency === 'yearly') {
    const next = `${Number(start.slice(0, 4)) + 1}${start.slice(4)}`
    return end < next
  }
  return end === start
}

/**
 * "Cada mes desde enero de 2026", "Cada mes de enero de 2026 a junio de 2027", "Cada año en
 * marzo desde 2026", "Cada año en marzo, de 2026 a 2028", or "Solo en mayo de 2026".
 */
export function describeRecurrence(recurrence: Recurrence): string {
  const { frequency, start_month: start, end_month: end } = recurrence
  if (once(recurrence)) return `Solo en ${formatMonth(start).toLowerCase()}`
  if (frequency === 'yearly') {
    const every = `Cada año en ${formatMonthName(start)}`
    const from = start.slice(0, 4)
    return end == null ? `${every} desde ${from}` : `${every}, de ${from} a ${end.slice(0, 4)}`
  }
  const from = formatMonth(start).toLowerCase()
  return end == null
    ? `Cada mes desde ${from}`
    : `Cada mes de ${from} a ${formatMonth(end).toLowerCase()}`
}

/** Whether a last month (empty: none) is not before the first one, as the API requires. */
export function monthsInOrder(start: string, end: string): boolean {
  return end === '' || end >= start
}
