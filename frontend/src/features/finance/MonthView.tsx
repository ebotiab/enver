// Mes: one month at a glance. What was spent, drawn as a ring shared out by category, beside
// what came in and what that leaves; each category against its budget; every movement by day;
// and, last, what is planned for the month and what is shared (when that module is on).
import { ChevronLeft, ChevronRight, Plus, Upload } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router'

import { $api, type Category, type FinanceSummary, type Transaction } from '../../api/client'
import { useCurrency, useProfile } from '../../app/session'
import { cx } from '../../lib/cx'
import { addMonths, formatMonth, formatRelativeDay, monthOf, today } from '../../lib/dates'
import { formatMoney } from '../../lib/money'
import { Button, IconButton } from '../../ui/Button'
import { Donut } from '../../ui/Donut'
import { Meter } from '../../ui/Meter'
import { Empty, LoadError, Loading, Panel, Section } from '../../ui/Page'
import { Sheet } from '../../ui/Sheet'
import { categoryAccent, categoryColour } from './categories'
import { CategoryMark, MovementMark } from './CategoryMark'
import {
  budgetStanding,
  categoryRows,
  formatShare,
  monthBalance,
  monthFromParam,
  movementAmount,
  movementDetail,
  movementEffect,
  movementsByDay,
  sharesLabel,
  spendingShares,
} from './month'
import { MonthPlan } from './MonthPlan'
import { ImportForm } from './ImportForm'
import { sharedNote } from './shared'
import { SharedExpenses } from './SharedExpenses'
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
  const sharing = useProfile().data?.shared_expenses ?? false
  const currency = useCurrency()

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
      ) : summary.isLoadingError || transactions.isLoadingError || categories.isLoadingError ? (
        <LoadError
          retry={() => {
            void summary.refetch()
            void transactions.refetch()
            void categories.refetch()
          }}
        />
      ) : (
        // On a phone: the summary, the movements, then the plan. On a wide screen the movements
        // take the main column and the rest sits beside them.
        <div className="grid grid-cols-1 gap-x-12 lg:grid-cols-[minmax(0,1fr)_21rem] lg:grid-rows-[auto_1fr]">
          <div className="lg:col-start-2 lg:row-start-1">
            <Spending spending={summary.data.spending} categories={categories.data} />
          </div>
          <div className="mt-8 lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:mt-0">
            <Movements
              month={month}
              transactions={transactions.data}
              categories={categories.data}
              sharing={sharing}
              onEdit={setEditing}
              onAdd={() => setEditing('new')}
              onImport={() => setImporting(true)}
            />
          </div>
          <div className="mt-8 lg:col-start-2 lg:row-start-2">
            <MonthPlan
              spending={summary.data.spending}
              categories={categories.data}
              currency={currency}
            />
            {sharing && <SharedExpenses month={month} currency={currency} />}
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
  const { spent_cents: spent, budget_cents: budget, income_cents: income } = spending
  const rows = categoryRows(spending.by_category)
  const shares = spendingShares(spending.by_category)
  const balance = monthBalance(spent, income)

  return (
    <>
      <Panel className="divide-y divide-line">
        <div className="px-4 py-4">
          {shares.length > 0 ? (
            <Donut
              className="mx-auto size-52"
              label={sharesLabel(shares)}
              slices={shares.map((share) => ({
                key: String(share.category_id ?? 'none'),
                value: share.spent_cents,
                colour: categoryColour(share.category_id, categories),
              }))}
            >
              <Spent spent={spent} currency={currency} />
            </Donut>
          ) : (
            // Nothing spent: no empty ring, just the figure.
            <Spent spent={spent} currency={currency} />
          )}
          {budget != null && (
            <div className="mt-4">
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
          <span className="text-ink-soft">Ingresos cobrados</span>
          <span>{formatMoney(income, currency)}</span>
        </p>
        {balance &&
          (balance.left_cents < 0 ? (
            <p className="px-4 py-3 font-medium text-danger">
              Has gastado {formatMoney(-balance.left_cents, currency)} más de lo ingresado
            </p>
          ) : (
            <div className="px-4 py-3">
              <p className="flex items-baseline justify-between gap-3 font-semibold">
                <span>Te queda</span>
                <span>{formatMoney(balance.left_cents, currency)}</span>
              </p>
              {balance.rate != null && (
                <p className="mt-0.5 text-sm text-ink-soft">El {balance.rate} % de lo ingresado</p>
              )}
            </div>
          ))}
      </Panel>

      {rows.length > 0 && (
        <Section title="Por categoría">
          <Panel className="divide-y divide-line">
            {rows.map((row) => {
              const share = shares.find((candidate) => candidate.category_id === row.category_id)
              return (
                <div
                  key={row.category_id ?? 'none'}
                  className="flex gap-3 px-4 py-3"
                  style={categoryAccent(row.category_id, categories)}
                >
                  <CategoryMark name={row.category_id == null ? '' : row.name} />
                  <div className="min-w-0 flex-1">
                    <p className="flex min-h-9 items-center justify-between gap-3">
                      <span className="min-w-0 font-medium">{row.name}</span>
                      <span className="shrink-0 text-right">
                        {share && (
                          <span className="mr-2 text-sm text-ink-soft">
                            {formatShare(share.percent)}
                          </span>
                        )}
                        {formatMoney(row.spent_cents, currency)}
                      </span>
                    </p>
                    {row.budget_cents != null && (
                      <div className="mt-1">
                        <Budget
                          spent={row.spent_cents}
                          budget={row.budget_cents}
                          label={`Gastado en ${row.name}`}
                          currency={currency}
                        />
                      </div>
                    )}
                  </div>
                </div>
              )
            })}
          </Panel>
        </Section>
      )}
    </>
  )
}

/** The month's spending in big: the middle of the ring, or on its own when there is no ring. */
function Spent({ spent, currency }: { spent: number; currency: string }) {
  return (
    <>
      <p className="text-ink-soft">Gastado</p>
      <p className="font-display text-2xl font-semibold tracking-tight tabular-nums whitespace-nowrap">
        {formatMoney(spent, currency)}
      </p>
    </>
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
  sharing,
  onEdit,
  onAdd,
  onImport,
}: {
  month: string
  transactions: Transaction[]
  categories: Category[]
  /** The shared-expenses module is on: say which movements are shared. */
  sharing: boolean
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
                className="flex min-h-11 w-full items-center gap-3 px-4 py-2.5 text-left first:rounded-t-2xl last:rounded-b-2xl hover:bg-accent-soft"
              >
                <MovementMark transaction={transaction} categories={categories} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{transaction.description}</span>
                  <span className="block truncate text-sm text-ink-soft">
                    {[
                      movementDetail(transaction, categories),
                      sharing && sharedNote(transaction, currency),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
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
