// The days of the week as seven round chips: a routine's days, a habit's.
import { WEEKDAYS } from '../lib/weekdays'

type Props = {
  /** ISO weekdays, 1 Monday … 7 Sunday. */
  value: readonly number[]
  onChange: (weekdays: number[]) => void
  label?: string
}

export function WeekdayPicker({ value, onChange, label = 'Días' }: Props) {
  function toggle(weekday: number, on: boolean) {
    const others = value.filter((other) => other !== weekday)
    onChange(on ? [...others, weekday].sort((a, b) => a - b) : others)
  }

  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium text-ink-soft">{label}</legend>
      <div className="flex flex-wrap gap-1.5">
        {WEEKDAYS.map((weekday) => (
          // A native checkbox drawn as a chip: the letter is what you see, the name what is read.
          <span key={weekday.value} className="relative inline-flex size-10">
            <input
              type="checkbox"
              aria-label={weekday.name}
              checked={value.includes(weekday.value)}
              onChange={(event) => toggle(weekday.value, event.target.checked)}
              className="peer size-10 cursor-pointer appearance-none rounded-full border border-line bg-surface transition-colors checked:border-accent checked:bg-accent hover:border-accent"
            />
            <span
              aria-hidden
              className="pointer-events-none absolute inset-0 flex items-center justify-center font-medium text-ink-soft peer-checked:text-on-accent"
            >
              {weekday.short}
            </span>
          </span>
        ))}
      </div>
    </fieldset>
  )
}
