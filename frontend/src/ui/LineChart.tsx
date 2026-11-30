// A small line chart in plain SVG: one series over time (weight, net worth). No chart library:
// the app only ever draws this.
type Point = { label: string; value: number }

type Props = {
  points: Point[]
  /** What the chart shows, for screen readers: "Peso de los últimos tres meses". */
  label: string
  /** How to write a value on the axis: `(v) => formatMoney(v)`. */
  format: (value: number) => string
  /** A reference line, e.g. a target weight. */
  target?: number | null
}

const WIDTH = 320
const HEIGHT = 120
const PAD = 6

export function LineChart({ points, label, format, target }: Props) {
  if (points.length < 2) return null
  const values = points.map((point) => point.value)
  if (target != null) values.push(target)
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min || 1
  const x = (index: number) => PAD + (index / (points.length - 1)) * (WIDTH - PAD * 2)
  const y = (value: number) => HEIGHT - PAD - ((value - min) / span) * (HEIGHT - PAD * 2)
  const path = points.map((point, index) => `${x(index)},${y(point.value)}`).join(' ')
  const last = points.at(-1) as Point
  const first = points[0] as Point

  return (
    <figure>
      <div className="flex gap-2">
        <div className="flex shrink-0 flex-col justify-between py-1 text-right text-xs whitespace-nowrap text-ink-faint">
          <span>{format(max)}</span>
          <span>{format(min)}</span>
        </div>
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          role="img"
          aria-label={`${label}: de ${format(first.value)} a ${format(last.value)}`}
          preserveAspectRatio="none"
          className="h-32 min-w-0 flex-1 overflow-visible"
        >
          <line x1={PAD} x2={WIDTH - PAD} y1={y(min)} y2={y(min)} className="stroke-line" />
          <line x1={PAD} x2={WIDTH - PAD} y1={y(max)} y2={y(max)} className="stroke-line" />
          {target != null && (
            <line
              x1={PAD}
              x2={WIDTH - PAD}
              y1={y(target)}
              y2={y(target)}
              strokeDasharray="4 4"
              className="stroke-ink-faint"
            />
          )}
          <polyline
            points={path}
            fill="none"
            strokeWidth={2.5}
            strokeLinejoin="round"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
            className="stroke-accent"
          />
          <circle cx={x(points.length - 1)} cy={y(last.value)} r={4} className="fill-accent" />
        </svg>
      </div>
      <figcaption className="mt-1 flex justify-between text-xs text-ink-faint">
        <span>{first.label}</span>
        <span>{last.label}</span>
      </figcaption>
    </figure>
  )
}
