// The month of the agenda: a calendar that marks the days with events. A tap on a day opens its
// week with that day marked.
import { ChevronLeft, ChevronRight } from 'lucide-react'

import { $api, type AgendaEvent } from '../../api/client'
import { cx } from '../../lib/cx'
import { addMonths, formatMonth, monthGrid, monthOf, today } from '../../lib/dates'
import { Button, IconButton } from '../../ui/Button'
import { LoadError, Loading, Panel } from '../../ui/Page'
import { CalendarNotice } from './CalendarNotice'
import { dayLabel, eventKey, eventsByDay } from './days'
import type { AgendaDay } from './useDay'

const WEEKDAYS = ['L', 'M', 'X', 'J', 'V', 'S', 'D']

/** How many event titles a day shows on a wide screen; a phone shows dots. */
const TITLES = 2
const DOTS = 3

export function MonthView({ day, chosen, setDay, goToDay }: AgendaDay) {
  const date = today()
  const current = monthOf(date)
  const month = monthOf(day)
  const weeks = monthGrid(month)
  const days = weeks.flat()
  const events = $api.useQuery('get', '/api/events', {
    params: { query: { start: days[0] ?? `${month}-01`, end: days.at(-1) ?? `${month}-01` } },
  })
  // Moving to another month looks at its 1st; back to this month, at today.
  const moveTo = (next: string) => setDay(next === current ? date : `${next}-01`)

  return (
    <>
      <div className="mb-4 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center">
          <IconButton label="Mes anterior" onClick={() => moveTo(addMonths(month, -1))}>
            <ChevronLeft className="size-5" aria-hidden />
          </IconButton>
          <IconButton label="Mes siguiente" onClick={() => moveTo(addMonths(month, 1))}>
            <ChevronRight className="size-5" aria-hidden />
          </IconButton>
          <h2 className="ml-1 truncate text-lg font-semibold tracking-tight">
            {formatMonth(month)}
          </h2>
        </div>
        {month !== current && (
          <Button variant="outline" size="sm" onClick={() => moveTo(current)}>
            Este mes
          </Button>
        )}
      </div>

      <CalendarNotice />
      {events.isPending ? (
        <Loading />
      ) : events.isLoadingError ? (
        <LoadError retry={() => void events.refetch()} />
      ) : (
        <Panel className="p-1 sm:p-2">
          <div aria-hidden className="grid grid-cols-7 pb-1 text-center text-sm text-ink-faint">
            {WEEKDAYS.map((weekday) => (
              <span key={weekday} className="py-1.5">
                {weekday}
              </span>
            ))}
          </div>
          <MonthDays
            days={days}
            byDay={eventsByDay(events.data, days)}
            month={month}
            date={date}
            marked={chosen ? day : null}
            onPick={goToDay}
          />
        </Panel>
      )}
    </>
  )
}

function MonthDays({
  days,
  byDay,
  month,
  date,
  marked,
  onPick,
}: {
  days: string[]
  byDay: Map<string, AgendaEvent[]>
  month: string
  date: string
  /** The day chosen before, if any. */
  marked: string | null
  onPick: (day: string) => void
}) {
  return (
    <ul className="grid grid-cols-7 gap-0.5">
      {days.map((day) => {
        const events = byDay.get(day) ?? []
        const isToday = day === date
        const outside = monthOf(day) !== month
        return (
          <li key={day}>
            <button
              type="button"
              aria-label={dayLabel(day, events.length)}
              aria-current={isToday ? 'date' : undefined}
              onClick={() => onPick(day)}
              className={cx(
                'flex min-h-12 w-full flex-col items-center gap-1 rounded-xl px-0.5 pt-1 pb-1.5 transition-colors hover:bg-accent-soft sm:min-h-24 sm:items-stretch sm:px-1',
                day === marked && 'ring-2 ring-accent ring-inset',
              )}
            >
              <span
                className={cx(
                  'grid size-7 place-items-center rounded-full font-display text-sm font-semibold sm:self-start',
                  isToday && 'bg-accent text-on-accent',
                  !isToday && outside && 'font-normal text-ink-faint',
                )}
              >
                {Number(day.slice(8))}
              </span>
              {events.length > 0 && (
                <>
                  <span className="flex gap-0.5 sm:hidden">
                    {events.slice(0, DOTS).map((event) => (
                      <span key={eventKey(event)} className="size-1.5 rounded-full bg-accent" />
                    ))}
                  </span>
                  <span className="hidden min-w-0 gap-0.5 text-left text-xs sm:grid">
                    {events.slice(0, TITLES).map((event) => (
                      <span
                        key={eventKey(event)}
                        className={cx(
                          'truncate rounded border-l-2 border-accent px-1 py-0.5',
                          event.external ? 'border-dashed' : 'bg-accent-soft',
                          outside && 'text-ink-soft',
                        )}
                      >
                        {event.title}
                      </span>
                    ))}
                    {events.length > TITLES && (
                      <span className="px-1 text-ink-soft">+{events.length - TITLES}</span>
                    )}
                  </span>
                </>
              )}
            </button>
          </li>
        )
      })}
    </ul>
  )
}
