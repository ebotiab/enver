// Ingresos previstos: what is expected to come in (a salary, extra payments), part of the
// budget. Without any for a month, that month's budget is unknown; none counts as collected.
import { Plus } from 'lucide-react'
import { useState } from 'react'

import { $api, type PlannedIncome } from '../../api/client'
import { useCurrency } from '../../app/session'
import { Button } from '../../ui/Button'
import { Empty, LoadError, Loading, Panel, Section } from '../../ui/Page'
import { Sheet } from '../../ui/Sheet'
import { describeRecurrence } from './fixed'
import { formatBudget } from './month'
import { PlannedIncomeForm } from './PlannedIncomeForm'

export function PlannedIncomes() {
  const currency = useCurrency()
  const incomes = $api.useQuery('get', '/api/planned-incomes')
  const [editing, setEditing] = useState<PlannedIncome | 'new' | null>(null)
  const addButton = (
    <Button onClick={() => setEditing('new')}>
      <Plus className="size-5" aria-hidden />
      Nuevo ingreso previsto
    </Button>
  )

  return (
    <Section title="Ingresos previstos">
      <p className="mb-4 text-ink-soft">
        Lo que esperas cobrar: la nómina, las pagas extra. Sin ingresos previstos en un mes, lo que
        queda ese mes es desconocido. No cuentan como cobrados hasta que anotas el movimiento.
      </p>
      {incomes.isPending ? (
        <Loading />
      ) : incomes.isLoadingError ? (
        <LoadError retry={() => void incomes.refetch()} />
      ) : incomes.data.length === 0 ? (
        <Empty action={addButton}>Todavía no tienes ingresos previstos.</Empty>
      ) : (
        <>
          <Panel className="divide-y divide-line">
            {incomes.data.map((income) => (
              <button
                key={income.id}
                type="button"
                onClick={() => setEditing(income)}
                className="flex min-h-11 w-full items-center justify-between gap-3 px-4 py-2.5 text-left first:rounded-t-2xl last:rounded-b-2xl hover:bg-accent-soft"
              >
                <span className="min-w-0">
                  <span className="block truncate font-medium">{income.name}</span>
                  <span className="block text-sm text-ink-soft">{describeRecurrence(income)}</span>
                </span>
                <span className="shrink-0">{formatBudget(income.amount_cents, currency)}</span>
              </button>
            ))}
          </Panel>
          <div className="mt-4">{addButton}</div>
        </>
      )}

      <Sheet
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? 'Nuevo ingreso previsto' : 'Editar ingreso previsto'}
      >
        {editing && (
          <PlannedIncomeForm
            income={editing === 'new' ? undefined : editing}
            onDone={() => setEditing(null)}
          />
        )}
      </Sheet>
    </Section>
  )
}
