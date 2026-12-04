// A small bar chart: one bar per period (the sessions of each week), each with its number on top,
// so that it reads without touching anything. Each bar is its own small SVG, named for screen
// readers; a period with nothing keeps its place as a stub on the baseline. No chart library.
import { cx } from '../lib/cx'

export type Bar = {
  key: string
  /** Under the bar, short: "23". */
  label: string
  value: number
  /** What the bar says, for screen readers: "Semana del 23 nov: 3 sesiones". */
  name: string
  /** The period we are in: drawn solid and labelled in the area's colour. */
  current?: boolean
}

export function BarChart({ bars, label }: { bars: Bar[]; label: string }) {
  const max = Math.max(1, ...bars.map((bar) => bar.value))
  return (
    <figure aria-label={label}>
      <div
        className="grid gap-1.5"
        style={{ gridTemplateColumns: `repeat(${bars.length}, minmax(0, 1fr))` }}
      >
        {bars.map((bar) => (
          <div
            key={bar.key}
            data-current={bar.current ? '' : undefined}
            className="flex min-w-0 flex-col items-center"
          >
            <div className="flex h-16 w-full md:h-28 flex-col items-center justify-end border-b border-line">
              <span
                aria-hidden
                className={cx(
                  'text-sm leading-5 font-semibold tabular-nums',
                  bar.current ? 'text-accent' : bar.value ? 'text-ink' : 'text-ink-faint',
                )}
              >
                {bar.value}
              </span>
              <svg
                role="img"
                aria-label={bar.name}
                viewBox="0 0 10 10"
                preserveAspectRatio="none"
                className="block w-full max-w-10 md:max-w-16 overflow-hidden rounded-t-md"
                style={{
                  height: bar.value ? `calc((100% - 1.5rem) * ${bar.value / max})` : '3px',
                }}
              >
                <rect
                  width="10"
                  height="10"
                  className={cx(
                    bar.value === 0 ? 'fill-line' : 'fill-accent',
                    bar.value > 0 && !bar.current && 'opacity-55',
                  )}
                />
              </svg>
            </div>
            <span
              aria-hidden
              className={cx(
                'mt-0.5 text-center text-xs leading-4 whitespace-nowrap',
                bar.current ? 'font-semibold text-accent' : 'text-ink-faint',
              )}
            >
              {bar.label}
            </span>
          </div>
        ))}
      </div>
    </figure>
  )
}
