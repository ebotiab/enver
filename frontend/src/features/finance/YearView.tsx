// Año: the twelve months of a year, planned against real. Planned are the planned income and
// the fixed expenses that fall in each month; real is what the movements say. A month without
// movements, or with nothing planned, leaves its cells empty instead of showing a zero.
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Link, useSearchParams } from 'react-router'

import { $api, type YearSummary } from '../../api/client'
import { useCurrency } from '../../app/session'
import { cx } from '../../lib/cx'
import { today } from '../../lib/dates'
import { Button, IconButton } from '../../ui/Button'
import { LoadError, Loading, Panel, Section } from '../../ui/Page'
import { figure, monthName, yearFromParam } from './year'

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
