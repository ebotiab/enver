// The year month by month: two bars a month (what came in, what was spent) and a line for what
// was kept. Plain SVG. A month without movements draws nothing; the legend and the figures
// below say the same in words, so the colours never carry the meaning alone.
import { useCurrency } from '../../app/session'
import { formatMoney } from '../../lib/money'
import { chartLabel, type ChartMonth } from './year'

const WIDTH = 360
const TOP = 8
const BOTTOM = 132
const SLOT = WIDTH / 12
const BAR = 9

const SERIES = [
  { name: 'Ingresos', colour: 'var(--accent)', line: false },
  { name: 'Gastos', colour: 'var(--ink-faint)', line: false },
  { name: 'Ahorro', colour: 'var(--ink)', line: true },
] as const

export function YearChart({ months }: { months: readonly ChartMonth[] }) {
  const currency = useCurrency()
  const values = months.flatMap((month) => [month.income ?? 0, month.spent ?? 0, month.saved ?? 0])
  const top = Math.max(...values, 1)
  // A month that spent more than it took in pulls the line under zero.
  const bottom = Math.min(...values, 0)
  const y = (value: number) => BOTTOM - ((value - bottom) / (top - bottom)) * (BOTTOM - TOP)
  const centre = (index: number) => index * SLOT + SLOT / 2
  const kept = months
    .map((month, index) => ({ index, saved: month.saved }))
    .filter((point): point is { index: number; saved: number } => point.saved !== null)
  // The line only joins months next to each other: it does not cross an empty month.
  const segments = kept.slice(1).flatMap((point, at) => {
    const before = kept[at]
    return before && before.index === point.index - 1 ? [[before, point] as const] : []
  })

  return (
    <figure>
      <svg
        viewBox={`0 0 ${WIDTH} 150`}
        role="img"
        aria-label={chartLabel(months, currency)}
        className="w-full"
      >
        <line x1={0} x2={WIDTH} y1={y(0)} y2={y(0)} stroke="var(--line)" strokeWidth={1} />
        {months.map((month, index) => (
          <g key={month.month}>
            {month.income !== null && month.income > 0 && (
              <rect
                x={centre(index) - BAR - 1}
                y={y(month.income)}
                width={BAR}
                height={y(0) - y(month.income)}
                rx={2}
                fill="var(--accent)"
              />
            )}
            {month.spent !== null && month.spent > 0 && (
              <rect
                x={centre(index) + 1}
                y={y(month.spent)}
                width={BAR}
                height={y(0) - y(month.spent)}
                rx={2}
                fill="var(--ink-faint)"
              />
            )}
            <text x={centre(index)} y={146} textAnchor="middle" fontSize={9} fill="var(--ink-soft)">
              {month.label}
            </text>
          </g>
        ))}
        {segments.map(([from, to]) => (
          <line
            key={to.index}
            x1={centre(from.index)}
            y1={y(from.saved)}
            x2={centre(to.index)}
            y2={y(to.saved)}
            stroke="var(--ink)"
            strokeWidth={1.5}
          />
        ))}
        {kept.map((point) => (
          <circle
            key={point.index}
            cx={centre(point.index)}
            cy={y(point.saved)}
            r={2.6}
            fill="var(--surface)"
            stroke="var(--ink)"
            strokeWidth={1.5}
          />
        ))}
      </svg>
      <figcaption className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-soft">
        {SERIES.map((series) => (
          <span key={series.name} className="inline-flex items-center gap-1.5">
            <span
              aria-hidden
              className={series.line ? 'h-0.5 w-4 rounded-full' : 'size-3 rounded-sm'}
              style={{ background: series.colour }}
            />
            {series.name}
          </span>
        ))}
        <span className="ml-auto">Hasta {formatMoney(top, currency, true)}</span>
      </figcaption>
    </figure>
  )
}
