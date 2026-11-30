// Mes: what was spent in one month against its budgets, category by category, what is planned
// for it (fixed expenses and subscriptions), and every movement of the month by day.
import { ChevronLeft, ChevronRight, Plus, Upload } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router'

import {
  $api,
  type Category,
  type FinanceSummary,
  type PlannedExpense,
  type Transaction,
} from '../../api/client'
import { useCurrency } from '../../app/session'
import { cx } from '../../lib/cx'
import { addMonths, formatMonth, formatRelativeDay, monthOf, today } from '../../lib/dates'
import { formatMoney } from '../../lib/money'
import { Button, IconButton } from '../../ui/Button'
import { Meter } from '../../ui/Meter'
import { Empty, LoadError, Loading, Panel, Section } from '../../ui/Page'
import { Sheet } from '../../ui/Sheet'
import {
  budgetStanding,
  categoryRows,
  monthFromParam,
  movementAmount,
  movementDetail,
  movementEffect,
  movementsByDay,
  plannedDetail,
} from './month'
import { ImportForm } from './ImportForm'
import { TransactionForm } from './TransactionForm'

/** The month on screen, kept in the URL (`?mes=YYYY-MM`); the current month leaves it clean. */
function useMonth(current: string): [string, (month: string) => void] {
  const [params, setParams] = useSearchParams()
  const month = monthFromParam(params.get('mes'), current)
  const setMonth = (next: string) => {
    setParams(
      (previous) => {
        const updated = new URLSearchParams(previous)
        if (next === current) updated.delete('mes')
        else updated.set('mes', next)
        return updated
      },
      { replace: true },
    )
  }
  return [month, setMonth]
}

export function MonthView() {
  const current = monthOf(today())
  const [month, setMonth] = useMonth(current)
  const [editing, setEditing] = useState<Transaction | 'new' | null>(null)
  const [importing, setImporting] = useState(false)
  const query = { params: { query: { month } } }
  const summary = $api.useQuery('get', '/api/finance/summary', query)
  const transactions = $api.useQuery('get', '/api/transactions', query)
  const categories = $api.useQuery('get', '/api/categories')

  return (
    <>
      <div className="mb-4 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center">
          <IconButton label="Mes anterior" onClick={() => setMonth(addMonths(month, -1))}>
            <ChevronLeft className="size-5" aria-hidden />
          </IconButton>
          <IconButton label="Mes siguiente" onClick={() => setMonth(addMonths(month, 1))}>
            <ChevronRight className="size-5" aria-hidden />
          </IconButton>
          <h2 className="ml-1 font-semibold tracking-tight sm:text-lg">{formatMonth(month)}</h2>
        </div>
        {month !== current && (
          <Button variant="outline" onClick={() => setMonth(current)}>
            Este mes
          </Button>
        )}
      </div>

      {summary.isPending || transactions.isPending || categories.isPending ? (
        <Loading />
      ) : summary.isError || transactions.isError || categories.isError ? (
        <LoadError
          retry={() => {
            void summary.refetch()
            void transactions.refetch()
            void categories.refetch()
          }}
        />
      ) : (
        // On a wide screen the movements take the main column and the summary sits beside them.
        <div className="grid gap-x-12 lg:grid-cols-[minmax(0,1fr)_21rem]">
          <div className="lg:col-start-2 lg:row-start-1">
            <Spending spending={summary.data.spending} categories={categories.data} />
          </div>
          <div className="mt-8 lg:col-start-1 lg:row-start-1 lg:mt-0">
            <Movements
              month={month}
              transactions={transactions.data}
              categories={categories.data}
              onEdit={setEditing}
              onAdd={() => setEditing('new')}
              onImport={() => setImporting(true)}
            />
          </div>
        </div>
      )}

      <Sheet
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? 'Anotar movimiento' : 'Editar movimiento'}
      >
        {editing && (
          <TransactionForm
            transaction={editing === 'new' ? undefined : editing}
            onDone={() => setEditing(null)}
          />
        )}
      </Sheet>
      <Sheet open={importing} onClose={() => setImporting(false)} title="Importar movimientos">
        <ImportForm onDone={() => setImporting(false)} />
      </Sheet>
    </>
  )
}

// Spent, against the budget ---------------------------------------------------------------------

function Spending({
  spending,
  categories,
}: {
  spending: FinanceSummary['spending']
  categories: readonly Category[]
}) {
  const currency = useCurrency()
  const { spent_cents: spent, budget_cents: budget } = spending
  const rows = categoryRows(spending.by_category)

  return (
    <>
      <Panel className="divide-y divide-line">
        <div className="px-4 py-4">
          <p className="text-ink-soft">Gastado</p>
          <p className="font-display text-3xl font-semibold tracking-tight">
            {formatMoney(spent, currency)}
          </p>
          {budget != null && (
            <div className="mt-3">
              <Budget
                spent={spent}
                budget={budget}
                label="Gastado del presupuesto del mes"
                currency={currency}
              />
            </div>
          )}
        </div>
        <p className="flex items-baseline justify-between gap-3 px-4 py-3">
          <span className="text-ink-soft">Ingresos</span>
          <span>{formatMoney(spending.income_cents, currency)}</span>
        </p>
      </Panel>

      {rows.length > 0 && (
        <Section title="Por categoría">
          <Panel className="divide-y divide-line">
            {rows.map((row) => (
              <div key={row.category_id ?? 'none'} className="px-4 py-3">
                <p className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 font-medium">{row.name}</span>
                  <span className="shrink-0">{formatMoney(row.spent_cents, currency)}</span>
                </p>
                {row.budget_cents != null && (
                  <div className="mt-2">
                    <Budget
                      spent={row.spent_cents}
                      budget={row.budget_cents}
                      label={`Gastado en ${row.name}`}
                      currency={currency}
                    />
                  </div>
                )}
              </div>
            ))}
          </Panel>
        </Section>
      )}

      {spending.planned.length > 0 && (
        <Planned
          planned={spending.planned}
          total={spending.planned_cents}
          categories={categories}
          currency={currency}
        />
      )}
    </>
  )
}

/** The fixed expenses that fall in the month: expected, not spent until there is a movement. */
function Planned({
  planned,
  total,
  categories,
  currency,
}: {
  planned: PlannedExpense[]
  total: number
  categories: readonly Category[]
  currency: string
}) {
  return (
    <Section title="Previsto">
      <p className="mb-3 text-sm text-ink-soft">
        Gastos fijos y suscripciones de este mes. No cuentan como gastado hasta que anotas el
        movimiento.
      </p>
      <Panel className="divide-y divide-line">
        {planned.map((expense) => (
          <p
            key={expense.fixed_expense_id}
            className="flex items-baseline justify-between gap-3 px-4 py-3"
          >
            <span className="min-w-0">
              <span className="block font-medium">{expense.name}</span>
              <span className="block text-sm text-ink-soft">
                {plannedDetail(expense, categories)}
              </span>
            </span>
            <span className="shrink-0">{formatMoney(expense.amount_cents, currency)}</span>
          </p>
        ))}
        <p className="flex items-baseline justify-between gap-3 px-4 py-3 font-semibold">
          <span>Total previsto</span>
          <span>{formatMoney(total, currency)}</span>
        </p>
      </Panel>
    </Section>
  )
}

/** The bar and, beneath it, what is left or by how much the spending is over. */
function Budget({
  spent,
  budget,
  label,
  currency,
}: {
  spent: number
  budget: number
  label: string
  currency: string
}) {
  return (
    <>
      {/* Refunds can leave a month below zero; the bar starts at zero. */}
      <Meter value={Math.max(spent, 0)} max={budget} label={label} />
      <p className={cx('mt-1.5 text-sm', spent > budget ? 'text-danger' : 'text-ink-soft')}>
        {budgetStanding(spent, budget, currency)}
      </p>
    </>
  )
}

// Movements -------------------------------------------------------------------------------------

function Movements({
  month,
  transactions,
  categories,
  onEdit,
  onAdd,
  onImport,
}: {
  month: string
  transactions: Transaction[]
  categories: Category[]
  onEdit: (transaction: Transaction) => void
  onAdd: () => void
  onImport: () => void
}) {
  const currency = useCurrency()
  const date = today()
  const days = movementsByDay(transactions)

  return (
    <Section
      title="Movimientos"
      action={
        <div className="flex items-center gap-1">
          <IconButton label="Importar movimientos de un CSV" onClick={onImport}>
            <Upload className="size-5" aria-hidden />
          </IconButton>
          <Button onClick={onAdd}>
            <Plus className="size-5" aria-hidden />
            {/* On a phone the word "movimiento" only reaches screen readers: it leaves room. */}
            Anotar<span className="max-sm:sr-only"> movimiento</span>
          </Button>
        </div>
      }
    >
      {days.length === 0 && (
        <Empty>No hay movimientos anotados en {formatMonth(month).toLowerCase()}.</Empty>
      )}
      {days.map(({ day, movements }) => (
        <div key={day} className="mt-4 first:mt-0">
          <h3 className="mb-1.5 px-1 font-sans text-sm font-medium text-ink-soft first-letter:uppercase">
            {formatRelativeDay(day, date)}
          </h3>
          <Panel className="divide-y divide-line">
            {movements.map((transaction) => (
              <button
                key={transaction.id}
                type="button"
                onClick={() => onEdit(transaction)}
                className="flex min-h-11 w-full items-center justify-between gap-3 px-4 py-2.5 text-left first:rounded-t-2xl last:rounded-b-2xl hover:bg-accent-soft"
              >
                <span className="min-w-0">
                  <span className="block truncate font-medium">{transaction.description}</span>
                  <span className="block truncate text-sm text-ink-soft">
                    {movementDetail(transaction, categories)}
                  </span>
                </span>
                <span
                  className={cx(
                    'shrink-0',
                    // Money that only changes place is not spending: it steps back.
                    movementEffect(transaction.kind) === 'moved' && 'text-ink-soft',
                  )}
                >
                  {movementAmount(transaction, currency)}
                </span>
              </button>
            ))}
          </Panel>
        </div>
      ))}
    </Section>
  )
}
