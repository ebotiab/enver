// The week as a strip of seven days, each with a mark per routine: what was done, what is left
// and what is on hold, at a glance. Tapping a day shows it below.
import { cx } from '../../lib/cx'
import { isoWeekday } from '../../lib/dates'
import { DayMark } from './DayMark'
import { dayEntries, dayName, type DayPlan } from './week'

const LETTERS = ['L', 'M', 'X', 'J', 'V', 'S', 'D']

/** More marks than this in a day show as the first ones and a count. */
const MAX_MARKS = 3

export function WeekStrip({
  days,
  date,
  selected,
  onSelect,
}: {
  days: DayPlan[]
  date: string
  selected: string
  onSelect: (day: string) => void
}) {
  return (
    <ul aria-label="Días de la semana" className="grid grid-cols-[repeat(7,minmax(0,1fr))] gap-1">
      {days.map((day) => {
        const entries = dayEntries(day)
        const isToday = day.day === date
        const isSelected = day.day === selected
        const shown = entries.length > MAX_MARKS ? entries.slice(0, MAX_MARKS - 1) : entries
        return (
          <li key={day.day} className="grid min-w-0">
            <button
              type="button"
              aria-pressed={isSelected}
              aria-current={isToday ? 'date' : undefined}
              aria-label={dayName(day, date)}
              onClick={() => onSelect(day.day)}
              className={cx(
                'flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 rounded-xl border-2 px-0.5 py-1 transition-colors',
                isSelected
                  ? 'border-accent bg-accent-soft'
                  : 'border-transparent bg-surface hover:border-line',
                day.day < date && !isSelected && 'opacity-85',
              )}
            >
              <span
                className={cx('text-xs font-medium', isToday ? 'text-accent' : 'text-ink-soft')}
              >
                {LETTERS[isoWeekday(day.day) - 1]}
              </span>
              <span
                className={cx(
                  'flex size-7 items-center justify-center rounded-full font-display leading-none font-semibold tabular-nums',
                  isToday && 'bg-accent text-on-accent',
                )}
              >
                {Number(day.day.slice(8))}
              </span>
              <span className="flex h-4 items-center gap-0.5">
                {entries.length === 0 ? (
                  <DayMark mark="rest" />
                ) : (
                  shown.map((entry) => <DayMark key={entry.key} mark={entry.mark} />)
                )}
                {shown.length < entries.length && (
                  <span className="text-[0.7rem] leading-none font-semibold text-ink-soft">
                    +{entries.length - shown.length}
                  </span>
                )}
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}
