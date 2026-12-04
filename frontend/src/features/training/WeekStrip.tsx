// The week as a strip of seven days, each with a mark per routine: what was done, what is left
// and what is on hold, at a glance. Tapping a day shows it below.
import { cx } from '../../lib/cx'
import { isoWeekday } from '../../lib/dates'
import { DayMark } from './DayMark'
import { dayEntries, dayName, type DayPlan, type Mark } from './week'

const LETTERS = ['L', 'M', 'X', 'J', 'V', 'S', 'D']

/**
 * What a day's cell has room for (about 40 px): two marks, three smaller ones, or two smaller
 * ones and a count of the rest. What asks for something goes first, so it is never the one left
 * out of sight.
 */
const MAX_MARKS = 3
const FIRST: Mark[] = ['missed', 'due', 'skipped', 'done', 'upcoming', 'paused']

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
        const entries = dayEntries(day).toSorted(
          (a, b) => FIRST.indexOf(a.mark) - FIRST.indexOf(b.mark),
        )
        const size = entries.length > 2 ? 'xs' : 'sm'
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
                'flex min-h-13 min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl border-2 py-1 transition-colors',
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
              <span data-marks className="flex h-4 max-w-full items-center gap-px">
                {entries.length === 0 ? (
                  <DayMark mark="rest" />
                ) : (
                  shown.map((entry) => <DayMark key={entry.key} mark={entry.mark} size={size} />)
                )}
                {shown.length < entries.length && (
                  <span className="pl-px text-[0.65rem] leading-none font-semibold text-ink-soft">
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
