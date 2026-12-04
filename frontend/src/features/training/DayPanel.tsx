// The day picked in the week's strip: today's routines still to do as cards to start from, and
// everything else as one row each, with its mark and a few chips. A logged workout opens to be
// corrected; a past day with nothing logged opens the form to log it late.
import { Clock, Plus } from 'lucide-react'

import type { Routine, Workout } from '../../api/client'
import { cx } from '../../lib/cx'
import { formatDayMonth, formatWeekday } from '../../lib/dates'
import { Chip } from '../../ui/Chip'
import { DayMark } from './DayMark'
import { PauseFold } from './PauseFold'
import { STATUS_LABELS } from './labels'
import { RoutineCard } from './RoutineCard'
import { dayEntries, MARK_LABELS, type DayEntry, type DayPlan } from './week'

export type Editing = { workout: Workout } | { routine: Routine; day: string } | null

export function DayPanel({
  day,
  date,
  onEdit,
  onStart,
}: {
  day: DayPlan
  date: string
  onEdit: (editing: Editing) => void
  onStart: (routine: Routine) => void
}) {
  const entries = dayEntries(day)
  const due = entries.filter((entry) => entry.mark === 'due')
  const rows = entries.filter((entry) => entry.mark !== 'due')
  const title =
    day.day === date ? 'Hoy' : `${formatWeekday(day.day)} ${formatDayMonth(day.day, date)}`
  return (
    <section aria-label={title} className="grid grid-cols-[minmax(0,1fr)] gap-2">
      {/* Today's cards say "Hoy" themselves, so that the first one fits on a phone's first screen. */}
      <h3 className={cx('font-display text-lg font-semibold', due.length > 0 && 'sr-only')}>
        {title}
      </h3>
      {due.map(
        ({ key, planned }) =>
          planned && (
            <RoutineCard
              key={key}
              routine={planned.routine}
              today
              onStart={onStart}
              onLog={() => onEdit({ routine: planned.routine, day: day.day })}
            />
          ),
      )}
      {rows.length > 0 && (
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-2">
          {rows.map((entry) => (
            <li key={entry.key}>
              <Row entry={entry} day={day.day} onEdit={onEdit} />
            </li>
          ))}
        </ul>
      )}
      {entries.length === 0 && (
        <p className={cx(ROW, 'text-ink-soft')}>
          <DayMark mark="rest" size="md" />
          Descanso
        </p>
      )}
    </section>
  )
}

const ROW =
  'flex min-h-13 w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-line px-3 py-2'

function Row({
  entry,
  day,
  onEdit,
}: {
  entry: DayEntry
  day: string
  onEdit: (editing: Editing) => void
}) {
  const workout = entry.workout ?? entry.planned.workout
  const content = (
    <>
      <DayMark mark={entry.mark} size="md" />
      <span className="min-w-0 flex-[1_1_9rem] font-medium [overflow-wrap:anywhere]">
        <span aria-hidden>{entry.name}</span>
        <span className="sr-only">{`${entry.name}, ${MARK_LABELS[entry.mark]}`}</span>
      </span>
      <span className="ml-auto flex flex-wrap justify-end gap-1.5">
        {workout && workout.status !== 'done' && <Chip>{STATUS_LABELS[workout.status]}</Chip>}
        {workout?.minutes ? <Chip icon={Clock}>{workout.minutes} min</Chip> : null}
        {!workout && entry.mark === 'paused' && (
          // Already in the row's name: said once.
          <span aria-hidden>
            <Chip>En pausa</Chip>
          </span>
        )}
        {!workout && entry.mark === 'upcoming' && entry.planned?.routine.target_minutes ? (
          <Chip icon={Clock}>{entry.planned.routine.target_minutes} min</Chip>
        ) : null}
        {entry.mark === 'missed' && (
          <Chip icon={Plus} tone="accent">
            Registrar
          </Chip>
        )}
      </span>
    </>
  )
  if (workout) {
    return (
      <button
        type="button"
        onClick={() => onEdit({ workout })}
        className={cx(ROW, 'text-left hover:border-ink-faint')}
      >
        {content}
      </button>
    )
  }
  if (entry.mark === 'missed' && entry.planned) {
    const { routine } = entry.planned
    return (
      <button
        type="button"
        onClick={() => onEdit({ routine, day })}
        className={cx(ROW, 'border-dashed text-left hover:border-ink-faint')}
      >
        {content}
      </button>
    )
  }
  if (entry.mark === 'paused' && entry.planned) {
    return (
      <PauseFold note={entry.planned.routine.pause_note ?? ''} className={cx(ROW, 'text-ink-soft')}>
        {content}
      </PauseFold>
    )
  }
  return <div className={ROW}>{content}</div>
}
