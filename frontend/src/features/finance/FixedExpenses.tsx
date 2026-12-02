// Gastos fijos y suscripciones: what falls due every month or every year, part of the budget.
// Each one is planned in the months it falls in (Mes shows them) and never counts as spent.
import { Plus } from 'lucide-react'
import { useState } from 'react'

import { $api, type Category, type FixedExpense } from '../../api/client'
import { useCurrency } from '../../app/session'
import { Button } from '../../ui/Button'
import { Empty, LoadError, Loading, Panel, Section } from '../../ui/Page'
import { Sheet } from '../../ui/Sheet'
import { describeRecurrence } from './fixed'
import { FixedExpenseForm } from './FixedExpenseForm'
import { formatBudget } from './month'

export function FixedExpenses({ categories }: { categories: readonly Category[] }) {
  const currency = useCurrency()
  const expenses = $api.useQuery('get', '/api/fixed-expenses')
  const [editing, setEditing] = useState<FixedExpense | 'new' | null>(null)
  const addButton = (
    <Button onClick={() => setEditing('new')}>
      <Plus className="size-5" aria-hidden />
      Nuevo gasto fijo
    </Button>
  )

  return (
    <Section title="Gastos fijos y suscripciones">
      <p className="mb-4 text-ink-soft">
        Lo que pagas cada mes o cada año. Aparece como previsto en su mes y no cuenta como gastado
        hasta que anotas el movimiento.
      </p>
      {expenses.isPending ? (
        <Loading />
      ) : expenses.isLoadingError ? (
        <LoadError retry={() => void expenses.refetch()} />
      ) : expenses.data.length === 0 ? (
        <Empty action={addButton}>Todavía no tienes gastos fijos ni suscripciones.</Empty>
      ) : (
        <>
          <Panel className="divide-y divide-line">
            {expenses.data.map((expense) => {
              const category = categories.find((candidate) => candidate.id === expense.category_id)
              return (
                <button
                  key={expense.id}
                  type="button"
                  onClick={() => setEditing(expense)}
                  className="flex min-h-11 w-full items-center justify-between gap-3 px-4 py-2.5 text-left first:rounded-t-2xl last:rounded-b-2xl hover:bg-accent-soft"
                >
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{expense.name}</span>
                    <span className="block text-sm text-ink-soft">
                      {describeRecurrence(expense)}
                      {category && ` · ${category.name}`}
                    </span>
                  </span>
                  <span className="shrink-0">{formatBudget(expense.amount_cents, currency)}</span>
                </button>
              )
            })}
          </Panel>
          <div className="mt-4">{addButton}</div>
        </>
      )}

      <Sheet
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? 'Nuevo gasto fijo' : 'Editar gasto fijo'}
      >
        {editing && (
          <FixedExpenseForm
            expense={editing === 'new' ? undefined : editing}
            onDone={() => setEditing(null)}
          />
        )}
      </Sheet>
    </Section>
  )
}
