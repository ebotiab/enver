// Año: the twelve months of a year, planned against real. Planned are the planned income and
// the fixed expenses that fall in each month; real is what the movements say. A month without
// movements, or with nothing planned, leaves its cells empty instead of showing a zero.
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Link, useSearchParams } from 'react-router'

import { $api, type Category, type YearSummary } from '../../api/client'
import { useCurrency } from '../../app/session'
import { cx } from '../../lib/cx'
import { today } from '../../lib/dates'
import { formatMoney } from '../../lib/money'
import { Button, IconButton } from '../../ui/Button'
import { Donut } from '../../ui/Donut'
import { LoadError, Loading, Panel, Section } from '../../ui/Page'
import { categoryAccent, categoryColour } from './categories'
import { CategoryMark } from './CategoryMark'
import { formatShare } from './month'
import { chartMonths, figure, monthName, saved, yearFromParam, yearShares } from './year'
import { YearChart } from './YearChart'

type Figures = YearSummary['totals']

/** The year on screen, kept in the URL (`?anio=YYYY`); the current year leaves it clean. */
function useYear(current: number): [number, (year: number) => void] {
  const [params, setParams] = useSearchParams()
  const year = yearFromParam(params.get('anio'), current)
  const setYear = (next: number) => {
    setParams(
      (previous) => {
        const updated = new URLSearchParams(previous)
        if (next === current) updated.delete('anio')
        else updated.set('anio', String(next))
        return updated
      },
      { replace: true },
    )
  }
  return [year, setYear]
}

export function YearView() {
  const current = Number(today().slice(0, 4))
  const [year, setYear] = useYear(current)
  const summary = $api.useQuery('get', '/api/finance/year', { params: { query: { year } } })
  // Only for the colours: each category keeps the one it has in the month.
  const categories = $api.useQuery('get', '/api/categories')

  return (
    <div className="max-w-2xl">
      <div className="mb-4 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center">
          <IconButton label="Año anterior" onClick={() => setYear(year - 1)}>
            <ChevronLeft className="size-5" aria-hidden />
          </IconButton>
          <IconButton label="Año siguiente" onClick={() => setYear(year + 1)}>
            <ChevronRight className="size-5" aria-hidden />
          </IconButton>
          <h2 className="ml-1 font-semibold tracking-tight sm:text-lg">{year}</h2>
        </div>
        {year !== current && (
          <Button variant="outline" onClick={() => setYear(current)}>
            Este año
          </Button>
        )}
      </div>

      {summary.isPending ? (
        <Loading />
      ) : summary.isLoadingError ? (
        <LoadError retry={() => void summary.refetch()} />
      ) : (
        <>
          <Glance summary={summary.data} categories={categories.data ?? []} />
          <h3 className="mt-8 mb-2 font-display text-lg font-semibold tracking-tight">
            Previsto y real
          </h3>
          <p className="mb-4 text-ink-soft">
            Lo previsto (ingresos previstos y gastos fijos) frente a lo real (lo cobrado y lo
            gastado según los movimientos). Un mes sin datos se queda vacío.
          </p>
          <Panel>
            <Figures title={`Total de ${year}`} figures={summary.data.totals} header />
          </Panel>
          <Section title="Mes a mes">
            <Panel className="divide-y divide-line">
              {/* Every month's table names its columns for screen readers; the eye reads them
                  once, here. */}
              <div aria-hidden className={cx(COLUMNS, 'px-4 pt-3 pb-1 text-sm text-ink-soft')}>
                <span />
                <span className="text-right">Previsto</span>
                <span className="text-right">Real</span>
              </div>
              {summary.data.months.map((month) => (
                <Figures
                  key={month.month}
                  title={monthName(month.month)}
                  to={`/dinero?mes=${month.month}`}
                  figures={month}
                />
              ))}
            </Panel>
          </Section>
        </>
      )}
    </div>
  )
}

/** The same columns in every table, so that the figures line up from month to month. */
const COLUMNS = 'grid grid-cols-[1fr_7.5rem_7.5rem] gap-x-2'

/** One month (or the year): income and spending, planned and real, as a small table. */
function Figures({
  title,
  to,
  figures,
  header = false,
}: {
  title: string
  to?: string
  figures: Figures
  /** Show the column names; otherwise only screen readers hear them. */
  header?: boolean
}) {
  const currency = useCurrency()
  return (
    <table className="w-full table-fixed">
      <colgroup>
        <col />
        <col className="w-[7.5rem]" />
        <col className="w-[8.5rem]" />
      </colgroup>
      <caption className="px-4 pt-3 text-left font-medium">
        {to ? (
          <Link to={to} className="inline-flex min-h-10 items-center hover:text-accent">
            {title}
          </Link>
        ) : (
          title
        )}
      </caption>
      <thead className={cx(!header && 'sr-only')}>
        <tr className="text-sm text-ink-soft">
          <th scope="col" className="px-4 text-left font-normal">
            <span className="sr-only">Concepto</span>
          </th>
          <th scope="col" className="px-2 text-right font-normal">
            Previsto
          </th>
          <th scope="col" className="pr-4 pl-2 text-right font-normal">
            Real
          </th>
        </tr>
      </thead>
      {/* Room under the last row, inside the panel. */}
      <tbody className="[&>tr:last-child>*]:pb-3">
        <Row
          label="Ingresos"
          planned={figures.planned_income_cents}
          real={figures.income_cents}
          currency={currency}
        />
        <Row
          label="Gastos"
          planned={figures.planned_cents}
          real={figures.spent_cents}
          currency={currency}
        />
      </tbody>
    </table>
  )
}

function Row({
  label,
  planned,
  real,
  currency,
}: {
  label: string
  planned: number | null | undefined
  real: number | null | undefined
  currency: string
}) {
  return (
    <tr>
      <th scope="row" className="py-1.5 pr-1 pl-4 text-left font-normal text-ink-soft">
        {label}
      </th>
      <Cell value={figure(planned, currency)} className="px-2" />
      <Cell value={figure(real, currency)} className="pr-4 pl-2" />
    </tr>
  )
}

function Cell({ value, className }: { value: string | null; className: string }) {
  return (
    <td className={cx('py-1.5 text-right whitespace-nowrap', className)}>
      {value ?? (
        <>
          <span aria-hidden className="text-ink-faint">
            —
          </span>
          <span className="sr-only">Sin datos</span>
        </>
      )}
    </td>
  )
}

// The year at a glance ----------------------------------------------------------------------

/** What the movements of the year say: the three figures, the chart and both ways of sharing. */
function Glance({
  summary,
  categories,
}: {
  summary: YearSummary
  categories: readonly Category[]
}) {
  const currency = useCurrency()
  const kept = saved(summary.totals)
  // A year without a single movement has nothing to draw: the tables below say what is planned.
  if (kept === null) return null
  const income = summary.totals.income_cents ?? 0
  const spent = summary.totals.spent_cents ?? 0
  const spending = yearShares(summary.spending ?? [])
  const sources = yearShares(summary.income ?? [])

  return (
    <>
      <Panel className="divide-y divide-line">
        <dl className="grid grid-cols-3 divide-x divide-line text-center">
          <Total label="Ingresado" value={formatMoney(income, currency, true)} />
          <Total label="Gastado" value={formatMoney(spent, currency, true)} />
          <Total
            label={kept < 0 ? 'De más' : 'Ahorrado'}
            value={formatMoney(Math.abs(kept), currency, true)}
            danger={kept < 0}
          />
        </dl>
        {kept < 0 && (
          <p className="px-4 py-3 font-medium text-danger">
            Has gastado {formatMoney(-kept, currency)} más de lo ingresado
          </p>
        )}
        <div className="px-4 py-4">
          <YearChart months={chartMonths(summary.months)} />
        </div>
      </Panel>

      {spending.length > 0 && (
        <Section title="Adónde va">
          <Panel className="divide-y divide-line">
            <div className="px-4 py-4">
              <Donut
                className="mx-auto size-44"
                label={`Reparto del gasto del año: ${spending
                  .map((each) => `${each.name} ${formatShare(each.percent)}`)
                  .join(', ')}`}
                slices={spending.map((each) => ({
                  key: String(each.category_id ?? 'none'),
                  value: each.cents,
                  colour: categoryColour(each.category_id, categories),
                }))}
              />
            </div>
            <ul aria-label="Gasto del año por categoría">
              {spending.map((each) => (
                <li
                  key={each.category_id ?? 'none'}
                  className="flex min-h-11 items-center gap-3 border-line px-4 py-2 not-first:border-t"
                  style={categoryAccent(each.category_id, categories)}
                >
                  <CategoryMark name={each.category_id == null ? '' : each.name} />
                  <span className="min-w-0 flex-1 font-medium">{each.name}</span>
                  <span className="shrink-0 text-sm text-ink-soft">
                    {formatShare(each.percent)}
                  </span>
                  <span className="w-28 shrink-0 text-right">
                    {formatMoney(each.cents, currency)}
                  </span>
                </li>
              ))}
            </ul>
          </Panel>
        </Section>
      )}

      {sources.length > 0 && (
        <Section title="De dónde viene">
          <Panel>
            <ul aria-label="Ingresos del año por categoría">
              {sources.map((each) => (
                <li
                  key={each.category_id ?? 'none'}
                  className="border-line px-4 py-3 not-first:border-t"
                >
                  <p className="flex items-baseline gap-3">
                    <span className="min-w-0 flex-1 font-medium">{each.name}</span>
                    <span className="shrink-0 text-sm text-ink-soft">
                      {formatShare(each.percent)}
                    </span>
                    <span className="w-28 shrink-0 text-right">
                      {formatMoney(each.cents, currency)}
                    </span>
                  </p>
                  {/* Its part of the income, drawn: the figure beside it says the same. */}
                  <div aria-hidden className="mt-2 h-2 overflow-hidden rounded-full bg-line">
                    <div
                      className="h-full rounded-full bg-accent"
                      style={{ width: `${Math.max(each.percent, 1)}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          </Panel>
        </Section>
      )}
    </>
  )
}

function Total({
  label,
  value,
  danger = false,
}: {
  label: string
  value: string
  danger?: boolean
}) {
  return (
    <div className="px-2 py-3">
      <dt className="text-sm text-ink-soft">{label}</dt>
      <dd
        className={cx(
          'font-display text-lg font-semibold tracking-tight sm:text-2xl',
          danger && 'text-danger',
        )}
      >
        {value}
      </dd>
    </div>
  )
}
