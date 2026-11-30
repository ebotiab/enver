// The first and last month of something planned (a fixed expense, planned income), with the
// message the form shows when the last one comes before the first.
import { TextField } from '../../ui/Field'

/** A month as the API writes it, for the browsers that show `type="month"` as plain text. */
const MONTH_PATTERN = '\\d{4}-(0[1-9]|1[0-2])'

type Props = {
  start: string
  end: string
  /** The last month comes before the first: say so. */
  invalid: boolean
  onStart: (month: string) => void
  onEnd: (month: string) => void
}

export function MonthRangeFields({ start, end, invalid, onStart, onEnd }: Props) {
  return (
    <>
      {/* A month picker is too wide for half a phone: one below the other there. */}
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField
          label="Primer mes"
          type="month"
          required
          pattern={MONTH_PATTERN}
          placeholder="2026-01"
          value={start}
          onChange={(event) => onStart(event.target.value)}
        />
        <TextField
          label="Último mes"
          hint="opcional"
          type="month"
          pattern={MONTH_PATTERN}
          placeholder="2026-12"
          aria-invalid={invalid}
          value={end}
          onChange={(event) => onEnd(event.target.value)}
        />
      </div>
      {invalid && (
        <p role="alert" className="-mt-2 text-sm text-danger">
          El último mes no puede ser anterior al primero.
        </p>
      )}
    </>
  )
}
