// Previsto: the month's plan beside what happened. The planned income, the fixed expenses that
// fall in the month and what the one leaves after the other. Without planned income the
// month's budget is unknown, never zero. Nothing here counts as collected or spent.
import { Link } from 'react-router'

import type { Category, FinanceSummary } from '../../api/client'
import { cx } from '../../lib/cx'
import { formatMoney } from '../../lib/money'
import { Panel, Section } from '../../ui/Page'
import { incomeDetail, plannedAmount, plannedDetail } from './month'

type Props = {
  spending: FinanceSummary['spending']
  categories: readonly Category[]
  currency: string
}

export function MonthPlan({ spending, categories, currency }: Props) {
  const {
    planned,
    planned_cents: expenses,
    planned_income: income,
    planned_income_cents: incomeCents,
    available_cents: available,
  } = spending

  return (
    <Section title="Previsto">
      <Panel className="divide-y divide-line">
        <p className="flex items-baseline justify-between gap-3 px-4 py-3">
          <span className="text-ink-soft">Ingresos previstos</span>
          <span className={cx(incomeCents == null && 'text-ink-soft')}>
            {plannedAmount(incomeCents, currency)}
          </span>
        </p>
        <p className="flex items-baseline justify-between gap-3 px-4 py-3">
          <span className="text-ink-soft">Gastos fijos</span>
          <span>{formatMoney(expenses, currency)}</span>
        </p>
        <p className="flex items-baseline justify-between gap-3 px-4 py-3 font-semibold">
          <span>Queda tras los gastos fijos</span>
          <span
            className={cx(
              available == null && 'font-normal text-ink-soft',
              available != null && available < 0 && 'text-danger',
            )}
          >
            {plannedAmount(available, currency)}
          </span>
        </p>
      </Panel>
      {incomeCents == null && (
        <div className="mt-2 text-sm text-ink-soft">
          <p>Sin ingresos previstos este mes, lo que queda es desconocido, no cero.</p>
          <Link
            to="/dinero?v=presupuesto"
            className="inline-flex min-h-10 items-center font-medium text-accent underline"
          >
            Añádelos en Presupuesto
          </Link>
        </div>
      )}

      {income.length + planned.length > 0 && (
        <>
          <p className="mt-4 mb-2 text-sm text-ink-soft">
            No cuentan como cobrado ni gastado hasta que anotas el movimiento.
          </p>
          <Panel className="divide-y divide-line">
            {income.map((item) => (
              <PlanRow
                key={`income-${item.planned_income_id}`}
                name={item.name}
                detail={incomeDetail(item)}
                amount={`+${formatMoney(item.amount_cents, currency)}`}
              />
            ))}
            {planned.map((expense) => (
              <PlanRow
                key={`expense-${expense.fixed_expense_id}`}
                name={expense.name}
                detail={plannedDetail(expense, categories)}
                amount={formatMoney(expense.amount_cents, currency)}
              />
            ))}
          </Panel>
        </>
      )}
    </Section>
  )
}

function PlanRow({ name, detail, amount }: { name: string; detail: string; amount: string }) {
  return (
    <p className="flex items-baseline justify-between gap-3 px-4 py-3">
      <span className="min-w-0">
        <span className="block font-medium">{name}</span>
        <span className="block text-sm text-ink-soft">{detail}</span>
      </span>
      <span className="shrink-0">{amount}</span>
    </p>
  )
}
