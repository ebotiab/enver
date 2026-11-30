// One month in words: how the spending stands against the budget, which categories deserve a
// row, and the movements day by day with what each one did to the month.
import type {
  Category,
  ExpectedIncome,
  FinanceSummary,
  PlannedExpense,
  Transaction,
} from '../../api/client'
import { formatMoney } from '../../lib/money'
import { KIND_LABELS } from './labels'

export type CategorySpending = FinanceSummary['spending']['by_category'][number]

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/

/** The month a URL asks for (`?mes=YYYY-MM`): the current one when absent or not a month. */
export function monthFromParam(param: string | null, current: string): string {
  return param !== null && MONTH.test(param) ? param : current
}

/** A budget without ",00": budgets are nearly always round numbers. */
export function formatBudget(cents: number, currency: string): string {
  return formatMoney(cents, currency, cents % 100 === 0)
}

/**
 * "Quedan 357,70 € de 1.200 € previstos", "62,00 € de más sobre 300 € previstos", or, when the
 * budget is spent to the cent (a rent, a fee), "Justo los 850 € previstos".
 */
export function budgetStanding(spent: number, budget: number, currency: string): string {
  const planned = `${formatBudget(budget, currency)} previstos`
  if (spent === budget) return `Justo los ${planned}`
  return spent > budget
    ? `${formatMoney(spent - budget, currency)} de más sobre ${planned}`
    : `Quedan ${formatMoney(budget - spent, currency)} de ${planned}`
}

/** The categories worth a row: those with spending in the month or with a budget to keep. */
export function categoryRows(byCategory: readonly CategorySpending[]): CategorySpending[] {
  return byCategory.filter(
    (category) => category.spent_cents !== 0 || category.budget_cents != null,
  )
}

/** What a movement does to the month: spending, money coming in, or money that only changes place. */
export type MovementEffect = 'spent' | 'received' | 'moved'

export function movementEffect(kind: Transaction['kind']): MovementEffect {
  if (kind === 'expense') return 'spent'
  return kind === 'income' || kind === 'refund' ? 'received' : 'moved'
}

/** The line under a movement: an expense's category; for anything else, what kind it is. */
export function movementDetail(transaction: Transaction, categories: readonly Category[]): string {
  const category = categories.find((candidate) => candidate.id === transaction.category_id)
  if (transaction.kind === 'expense') return category?.name ?? 'Sin categoría'
  const label = KIND_LABELS[transaction.kind]
  // A refund is taken off its category's spending, so say which one.
  return transaction.kind === 'refund' && category ? `${label}, ${category.name}` : label
}

/** "54,30 €" for what leaves, "+1.900,00 €" for what comes in. */
export function movementAmount(
  transaction: Pick<Transaction, 'amount_cents' | 'kind'>,
  currency: string,
): string {
  const amount = formatMoney(transaction.amount_cents, currency)
  return movementEffect(transaction.kind) === 'received' ? `+${amount}` : amount
}

export type MovementDay = { day: string; movements: Transaction[] }

/** The movements grouped by day, newest day first; within a day, in the order given. */
export function movementsByDay(transactions: readonly Transaction[]): MovementDay[] {
  const days = new Map<string, Transaction[]>()
  for (const transaction of transactions) {
    const movements = days.get(transaction.day)
    if (movements) movements.push(transaction)
    else days.set(transaction.day, [transaction])
  }
  return [...days]
    .map(([day, movements]) => ({ day, movements }))
    .sort((a, b) => b.day.localeCompare(a.day))
}

/** The line under a planned expense: its category, and "anual" when it falls once a year. */
export function plannedDetail(
  expense: Pick<PlannedExpense, 'category_id' | 'frequency'>,
  categories: readonly Category[],
): string {
  const category = categories.find((candidate) => candidate.id === expense.category_id)
  const name = category?.name ?? 'Sin categoría'
  return expense.frequency === 'yearly' ? `${name} · anual` : name
}

/** The line under planned income: "Ingreso", or "Ingreso · anual" when it comes once a year. */
export function incomeDetail(income: Pick<ExpectedIncome, 'frequency'>): string {
  return income.frequency === 'yearly' ? 'Ingreso · anual' : 'Ingreso'
}

/** A planned amount, or "Desconocido" when there is no plan to say it: never a zero. */
export function plannedAmount(cents: number | null | undefined, currency: string): string {
  return cents == null ? 'Desconocido' : formatMoney(cents, currency)
}
