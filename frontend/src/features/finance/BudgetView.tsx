// Presupuesto: the spending categories and what is planned for each one every month, the
// planned income and the fixed expenses and subscriptions.
import { Plus } from 'lucide-react'
import { useState } from 'react'

import { $api, type Category } from '../../api/client'
import { useCurrency } from '../../app/session'
import { cx } from '../../lib/cx'
import { Button } from '../../ui/Button'
import { Empty, LoadError, Loading, Panel, Section } from '../../ui/Page'
import { Sheet } from '../../ui/Sheet'
import { budgetTotal, nextPosition } from './budget'
import { incomeSources } from './categories'
import { CategoryForm } from './CategoryForm'
import { FixedExpenses } from './FixedExpenses'
import { formatBudget } from './month'
import { PlannedIncomes } from './PlannedIncomes'

export function BudgetView() {
  const currency = useCurrency()
  const categories = $api.useQuery('get', '/api/categories')
  const [editing, setEditing] = useState<Category | 'new' | 'new-income' | null>(null)
  const sources = $api.useQuery('get', '/api/categories', {
    params: { query: { kind: 'income' } },
  })

  if (categories.isPending) return <Loading />
  if (categories.isLoadingError) return <LoadError retry={() => void categories.refetch()} />
  const inUse = categories.data.filter((category) => !category.archived)
  const archived = categories.data.filter((category) => category.archived)
  const addButton = (
    <Button onClick={() => setEditing('new')}>
      <Plus className="size-5" aria-hidden />
      Nueva categoría
    </Button>
  )

  return (
    <div className="max-w-2xl">
      <p className="mb-4 text-ink-soft">
        Lo que piensas gastar cada mes en cada categoría. El mes se compara con esto.
      </p>
      {inUse.length === 0 ? (
        <Empty action={addButton}>Todavía no tienes categorías.</Empty>
      ) : (
        <>
          <Panel className="divide-y divide-line">
            <CategoryRows categories={inUse} currency={currency} onEdit={setEditing} />
            <p className="flex items-baseline justify-between gap-3 px-4 py-3 font-semibold">
              <span>Total al mes</span>
              <span>{formatBudget(budgetTotal(inUse), currency)}</span>
            </p>
          </Panel>
          <div className="mt-4">{addButton}</div>
        </>
      )}

      {archived.length > 0 && (
        <Section title="Archivadas">
          <Panel className="divide-y divide-line opacity-60">
            <CategoryRows categories={archived} currency={currency} onEdit={setEditing} />
          </Panel>
        </Section>
      )}

      <Section title="Categorías de ingreso">
        <p className="mb-3 text-ink-soft">
          De dónde viene el dinero. Se eligen al anotar un ingreso y el año las suma.
        </p>
        {incomeSources(sources.data).length > 0 && (
          <Panel className="mb-4 divide-y divide-line">
            {incomeSources(sources.data).map((source) => (
              <button
                key={source.id}
                type="button"
                onClick={() => setEditing(source)}
                className={cx(
                  'flex min-h-11 w-full items-center px-4 py-2.5 text-left font-medium first:rounded-t-2xl last:rounded-b-2xl hover:bg-accent-soft',
                  source.archived && 'opacity-60',
                )}
              >
                <span className="min-w-0 truncate">{source.name}</span>
                {source.archived && (
                  <span className="ml-auto shrink-0 text-sm font-normal text-ink-soft">
                    Archivada
                  </span>
                )}
              </button>
            ))}
          </Panel>
        )}
        <Button variant="outline" onClick={() => setEditing('new-income')}>
          <Plus className="size-5" aria-hidden />
          Añadir categoría de ingreso
        </Button>
      </Section>

      <PlannedIncomes />
      <FixedExpenses categories={categories.data} />

      <Sheet
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={
          editing === 'new'
            ? 'Nueva categoría'
            : editing === 'new-income'
              ? 'Nueva categoría de ingreso'
              : 'Editar categoría'
        }
      >
        {editing && (
          <CategoryForm
            category={typeof editing === 'string' ? undefined : editing}
            kind={editing === 'new-income' ? 'income' : 'expense'}
            position={nextPosition(
              editing === 'new-income' || (typeof editing !== 'string' && editing.kind === 'income')
                ? incomeSources(sources.data)
                : categories.data,
            )}
            onDone={() => setEditing(null)}
          />
        )}
      </Sheet>
    </div>
  )
}

function CategoryRows({
  categories,
  currency,
  onEdit,
}: {
  categories: Category[]
  currency: string
  onEdit: (category: Category) => void
}) {
  return categories.map((category) => (
    <button
      key={category.id}
      type="button"
      onClick={() => onEdit(category)}
      className="flex min-h-11 w-full items-center justify-between gap-3 px-4 py-2.5 text-left first:rounded-t-2xl last:rounded-b-2xl hover:bg-accent-soft"
    >
      <span className="min-w-0 truncate font-medium">{category.name}</span>
      <span className={cx('shrink-0', category.monthly_budget_cents == null && 'text-ink-soft')}>
        {category.monthly_budget_cents == null
          ? 'Sin presupuesto'
          : formatBudget(category.monthly_budget_cents, currency)}
      </span>
    </button>
  ))
}
