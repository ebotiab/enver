import { cx } from '../lib/cx'

type Props = {
  value: number
  max: number
  /** What the bar measures, for screen readers: "Gastado en Alimentación". */
  label: string
  /** The value in words, when the numbers alone do not say it: "2 de 9 sesiones". */
  text?: string
}

/** How much of a limit is used. Past the limit, the bar turns to the danger colour. */
export function Meter({ value, max, label, text }: Props) {
  const ratio = max > 0 ? value / max : 0
  const over = ratio > 1
  return (
    <div
      // A native <meter> cannot be styled the same in every browser; the role says the same thing.
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={text}
      className="h-2 overflow-hidden rounded-full bg-line"
    >
      <div
        className={cx('h-full rounded-full', over ? 'bg-danger' : 'bg-accent')}
        style={{ width: `${Math.min(Math.max(ratio, 0), 1) * 100}%` }}
      />
    </div>
  )
}
