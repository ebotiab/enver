// Movimientos: every movement of the month by day, with a search and two filters over them.
// While something is filtered, a line says how many are left and what they add up to.
import { Plus, Upload } from 'lucide-react'

import type { Category, Transaction } from '../../api/client'
import { useCurrency } from '../../app/session'
import { cx } from '../../lib/cx'
import { formatMonth, formatRelativeDay, today } from '../../lib/dates'
import { Button, IconButton } from '../../ui/Button'
import { Empty, Panel, Section } from '../../ui/Page'
import { MovementMark } from './CategoryMark'
import { KIND_LABELS } from './labels'
import { movementAmount, movementDetail, movementEffect, movementsByDay } from './month'
import {
  findMovements,
  isFiltering,
  NO_FILTERS,
  totalLine,
  type MovementFilters,
} from './movements'
import { sharedNote } from './shared'

const CONTROL =
  'min-w-0 rounded-xl border border-line bg-surface px-3 py-2.5 placeholder:text-ink-faint focus:border-accent'

type Props = {
  month: string
  transactions: Transaction[]
  categories: Category[]
  /** The income categories: only to name where an income comes from. */
  sources?: readonly Category[]
  /** The shared-expenses module is on: say which movements are shared. */
  sharing: boolean
  filters: MovementFilters
  onFilter: (filters: MovementFilters) => void
  onEdit: (transaction: Transaction) => void
  onAdd: () => void
  onImport: () => void
}

export function Movements({
  month,
  transactions,
  categories,
  sources = [],
  sharing,
  filters,
  onFilter,
  onEdit,
  onAdd,
  onImport,
}: Props) {
  const currency = useCurrency()
  const date = today()
  const filtering = isFiltering(filters)
  const found = findMovements(transactions, filters)
  const days = movementsByDay(found)
  // Archived categories stay in the list while a movement of the month is filed under them.
  const used = new Set(transactions.map((transaction) => transaction.category_id))
  // So does the one being filtered by, whatever the month: the select always says what filters.
  const offered = categories.filter(
    (category) => !category.archived || used.has(category.id) || category.id === filters.category,
  )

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
      {/* A month without movements has nothing to search, unless a filter came from another. */}
      {transactions.length === 0 && !filtering ? (
        <Empty>No hay movimientos anotados en {formatMonth(month).toLowerCase()}.</Empty>
      ) : (
        <>
          <fieldset aria-label="Buscar y filtrar movimientos" className="mb-3 grid min-w-0 gap-2">
            <input
              type="search"
              aria-label="Buscar movimiento"
              placeholder="Buscar por concepto…"
              value={filters.search}
              onChange={(event) => onFilter({ ...filters, search: event.target.value })}
              className={CONTROL}
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                aria-label="Filtrar por tipo"
                value={filters.kind ?? ''}
                onChange={(event) =>
                  onFilter({
                    ...filters,
                    kind: (event.target.value || null) as MovementFilters['kind'],
                  })
                }
                className={CONTROL}
              >
                <option value="">Todos los tipos</option>
                {Object.entries(KIND_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filtrar por categoría"
                value={filters.category ?? ''}
                onChange={(event) => {
                  const value = event.target.value
                  onFilter({
                    ...filters,
                    category: value === '' ? null : value === 'none' ? 'none' : Number(value),
                  })
                }}
                className={CONTROL}
              >
                <option value="">Todas las categorías</option>
                {offered.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
                <option value="none">Sin categoría</option>
              </select>
            </div>
          </fieldset>
          {filtering && (
            <div className="mb-3 flex min-h-10 flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <output className="text-sm text-ink-soft">
                {found.length === 0 ? 'Ningún movimiento coincide.' : totalLine(found, currency)}
              </output>
              <Button variant="outline" onClick={() => onFilter(NO_FILTERS)}>
                Quitar filtros
              </Button>
            </div>
          )}
        </>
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
                      movementDetail(
                        transaction,
                        transaction.kind === 'income' ? sources : categories,
                      ),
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
