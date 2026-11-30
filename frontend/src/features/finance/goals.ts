// A savings goal in words: how much is left, and what to put aside each month to arrive on
// time. The figures come computed from the API; here they are only said.
import type { SavingsGoal } from '../../api/client'
import { formatMonth } from '../../lib/dates'
import { formatBudget } from './month'

/** "Faltan 4.200 € de 5.000 €", or "Conseguido: 5.000 €" once nothing is left. */
export function goalStanding(
  goal: Pick<SavingsGoal, 'target_cents' | 'remaining_cents'>,
  currency: string,
): string {
  const target = formatBudget(goal.target_cents, currency)
  if (goal.remaining_cents <= 0) return `Conseguido: ${target}`
  return `Faltan ${formatBudget(goal.remaining_cents, currency)} de ${target}`
}

/**
 * "Aparta 600 € al mes hasta mayo de 2027", "Aparta 4.200 € este mes", "La fecha ya pasó", or
 * null once the goal is reached.
 */
export function goalPace(
  goal: Pick<SavingsGoal, 'remaining_cents' | 'months_left' | 'monthly_cents' | 'target_day'>,
  currency: string,
): string | null {
  if (goal.remaining_cents <= 0) return null
  if (goal.months_left == null || goal.monthly_cents == null) return 'La fecha ya pasó'
  const amount = formatBudget(goal.monthly_cents, currency)
  if (goal.months_left === 1) return `Aparta ${amount} este mes`
  return `Aparta ${amount} al mes hasta ${formatMonth(goal.target_day.slice(0, 7)).toLowerCase()}`
}
