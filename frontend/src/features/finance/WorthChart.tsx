// The net worth over time, with what it is held in: cash, investments and pensions stacked as
// bands, and the net worth itself as a line over them (lower than the bands when there are
// debts, higher with what the bands leave out). Plain SVG. The legend says each part's latest
// amount in words, so the colours never carry the meaning alone.
import type { FinanceSummary } from '../../api/client'
import { useCurrency } from '../../app/session'
import { formatDayMonth } from '../../lib/dates'
import { formatMoney } from '../../lib/money'
import { holdingsIn } from './accounts'

type Point = FinanceSummary['history'][number]

const WIDTH = 320
const HEIGHT = 140
const PAD = 6

export function WorthChart({ history }: { history: readonly Point[] }) {
  const currency = useCurrency()
  const first = history[0]
  const last = history.at(-1)
  if (!first || !last || history.length < 2) return null
  const money = (cents: number) => formatMoney(cents, currency, true)
  const holdings = holdingsIn(history)
  const stacked = (point: Point, upTo: number) =>
    holdings.slice(0, upTo).reduce((sum, holding) => sum + point[holding.key], 0)
  const tops = history.flatMap((point) => [point.value_cents, stacked(point, holdings.length)])
  const max = Math.max(...tops, 1)
  // Owing more than is owned pulls the line under zero.
  const min = Math.min(...history.map((point) => point.value_cents), 0)
  const x = (index: number) => PAD + (index / (history.length - 1)) * (WIDTH - PAD * 2)
  const y = (value: number) => HEIGHT - PAD - ((value - min) / (max - min)) * (HEIGHT - PAD * 2)
  const edge = (upTo: number) =>
    history.map((point, index) => `${x(index)},${y(stacked(point, upTo))}`)
  const line = history.map((point, index) => `${x(index)},${y(point.value_cents)}`).join(' ')
  const parts = holdings
    .map((holding) => `${holding.label.toLowerCase()} ${money(last[holding.key])}`)
    .join(', ')

  return (
    <figure>
      <div className="flex gap-2">
        <div className="flex shrink-0 flex-col justify-between py-1 text-right text-xs whitespace-nowrap text-ink-faint">
          <span>{money(max)}</span>
          <span>{money(min)}</span>
        </div>
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          role="img"
          aria-label={`Evolución del patrimonio: de ${money(first.value_cents)} a ${money(last.value_cents)}${parts && `. Ahora, ${parts}`}`}
          preserveAspectRatio="none"
          className="h-36 min-w-0 flex-1 overflow-visible"
        >
          {holdings.map((holding, index) => (
            <polygon
              key={holding.key}
              points={[...edge(index + 1), ...edge(index).toReversed()].join(' ')}
              fill={holding.colour}
              fillOpacity={0.3}
            />
          ))}
          {holdings.map((holding, index) => (
            <polyline
              key={holding.key}
              points={edge(index + 1).join(' ')}
              fill="none"
              stroke={holding.colour}
              strokeWidth={1.5}
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          ))}
          <line x1={PAD} x2={WIDTH - PAD} y1={y(0)} y2={y(0)} className="stroke-line" />
          <polyline
            points={line}
            fill="none"
            strokeWidth={2.5}
            strokeLinejoin="round"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
            className="stroke-ink"
          />
          <circle cx={x(history.length - 1)} cy={y(last.value_cents)} r={4} className="fill-ink" />
        </svg>
      </div>
      <div className="mt-1 flex justify-between text-xs text-ink-faint">
        <span>{formatDayMonth(first.day)}</span>
        <span>{formatDayMonth(last.day)}</span>
      </div>
      <figcaption className="mt-3">
        <ul
          aria-label="De qué está hecho"
          className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-ink-soft"
        >
          <li className="inline-flex items-center gap-1.5">
            <span aria-hidden className="h-0.5 w-4 rounded-full bg-ink" />
            Patrimonio neto
          </li>
          {holdings.map((holding) => (
            <li key={holding.key} className="inline-flex items-center gap-1.5">
              <span
                aria-hidden
                className="size-3 rounded-sm"
                style={{ background: holding.colour }}
              />
              {holding.label}
              <span className="font-medium text-ink">{money(last[holding.key])}</span>
            </li>
          ))}
        </ul>
      </figcaption>
    </figure>
  )
}
