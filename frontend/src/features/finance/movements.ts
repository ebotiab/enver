// Finding movements: which ones a search and its filters leave, what those add up to, and the
// category a description was filed under the last time. Pure code.
import type { Transaction } from '../../api/client'
import { formatMoney } from '../../lib/money'
import { plain } from '../meals/recipes'
import { movementEffect } from './month'

export type MovementFilters = {
  /** Words of the description, whatever their accents and capitals. */
  search: string
  kind: Transaction['kind'] | null
  /** A category's id, `'none'` for what has no category, or null for any. */
  category: number | 'none' | null
}

export const NO_FILTERS: MovementFilters = { search: '', kind: null, category: null }

export function isFiltering(filters: MovementFilters): boolean {
  return filters.search.trim() !== '' || filters.kind !== null || filters.category !== null
}

/** Only expenses and refunds are filed under a category: nothing else matches one. */
function inCategory(transaction: Transaction, category: number | 'none'): boolean {
  if (transaction.kind !== 'expense' && transaction.kind !== 'refund') return false
  return category === 'none'
    ? transaction.category_id == null
    : transaction.category_id === category
}

/** The movements a search and its filters leave, in the order given. Every word must be there. */
export function findMovements(
  transactions: readonly Transaction[],
  filters: MovementFilters,
): Transaction[] {
  const words = plain(filters.search).split(/\s+/).filter(Boolean)
  return transactions.filter((transaction) => {
    if (filters.kind !== null && transaction.kind !== filters.kind) return false
    if (filters.category !== null && !inCategory(transaction, filters.category)) return false
    const description = plain(transaction.description)
    return words.every((word) => description.includes(word))
  })
}

export type MovementsTotal = {
  count: number
  /** Expenses minus refunds, counting only one's own share of a shared expense. */
  spent_cents: number
  income_cents: number
  /** Money that only changed place: invested, withdrawn or moved. */
  moved_cents: number
}

export function movementsTotal(transactions: readonly Transaction[]): MovementsTotal {
  const total = { count: transactions.length, spent_cents: 0, income_cents: 0, moved_cents: 0 }
  for (const transaction of transactions) {
    if (transaction.kind === 'expense') total.spent_cents += transaction.own_cents
    else if (transaction.kind === 'refund') total.spent_cents -= transaction.own_cents
    else if (transaction.kind === 'income') total.income_cents += transaction.amount_cents
    else total.moved_cents += transaction.amount_cents
  }
  return total
}

/**
 * "3 movimientos · 120,50 € gastados · 1.900,00 € ingresados": what a filtered list adds up to,
 * each kind of money apart, and only the kinds that are there.
 */
export function totalLine(transactions: readonly Transaction[], currency: string): string {
  const total = movementsTotal(transactions)
  const parts = [total.count === 1 ? '1 movimiento' : `${total.count} movimientos`]
  const has = (effect: ReturnType<typeof movementEffect>, kind?: Transaction['kind']) =>
    transactions.some(
      (transaction) =>
        movementEffect(transaction.kind) === effect &&
        (kind === undefined || transaction.kind === kind),
    )
  if (has('spent') || has('received', 'refund')) {
    parts.push(
      total.spent_cents < 0
        ? `${formatMoney(-total.spent_cents, currency)} devueltos`
        : `${formatMoney(total.spent_cents, currency)} gastados`,
    )
  }
  if (has('received', 'income'))
    parts.push(`${formatMoney(total.income_cents, currency)} ingresados`)
  if (has('moved')) parts.push(`${formatMoney(total.moved_cents, currency)} movidos`)
  return parts.join(' · ')
}

/**
 * The category the latest expense with this description was filed under, or null: none had one,
 * or the description is new. `transactions` come newest first, as the API gives them.
 */
export function lastCategory(
  description: string,
  transactions: readonly Pick<Transaction, 'description' | 'kind' | 'category_id'>[],
): number | null {
  const wanted = plain(description).trim()
  if (wanted === '') return null
  const before = transactions.find(
    (transaction) =>
      transaction.kind === 'expense' && plain(transaction.description).trim() === wanted,
  )
  return before?.category_id ?? null
}

/** The descriptions already used, each once, newest first: what the form offers to complete. */
export function knownDescriptions(
  transactions: readonly Pick<Transaction, 'description'>[],
): string[] {
  const seen = new Map<string, string>()
  for (const { description } of transactions) {
    const key = plain(description).trim()
    if (key !== '' && !seen.has(key)) seen.set(key, description)
  }
  return [...seen.values()]
}
