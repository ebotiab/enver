// The budget: what the categories add up to, where a new one goes, and how the API says that a
// name is taken.
import type { Category } from '../../api/client'

/** What is planned per month: the budgets of the categories in use. */
export function budgetTotal(categories: readonly Category[]): number {
  return categories
    .filter((category) => !category.archived)
    .reduce((sum, category) => sum + (category.monthly_budget_cents ?? 0), 0)
}

/** The API's limit for a position. */
const LAST_POSITION = 10_000

/** Where a new category goes: after every existing one. */
export function nextPosition(categories: readonly Category[]): number {
  const last = Math.max(-1, ...categories.map((category) => category.position))
  return Math.min(last + 1, LAST_POSITION)
}
