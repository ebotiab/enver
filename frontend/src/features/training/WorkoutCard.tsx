// One workout of the log as a card: what it was, its day and its figures as chips with icons, no
// sentences. A workout that was not done says so in words and with its mark, not only in grey.
import { Ban, Shuffle } from 'lucide-react'

import type { Workout } from '../../api/client'
import { cx } from '../../lib/cx'
import { formatShortDay } from '../../lib/dates'
import { Chip } from '../../ui/Chip'
import { DayMark } from './DayMark'
import { STATUS_LABELS } from './labels'
import { FACT_ICONS } from './factIcons'
import { workoutFacts, type Fact } from './log'
import { performed } from './week'

/** A chip's words: the number alone when its icon and unit say what it is. */
function chipText(fact: Fact): string {
  return fact.key === 'effort' || fact.key === 'pain' ? `${fact.label} ${fact.value}` : fact.value
}

/** "Fuerza A, vie 27 nov: duración 50 min, esfuerzo 7", or "Paseo, mar 24 nov, no hecho". */
function cardName(workout: Workout, facts: Fact[]): string {
  let name = `${workout.title}, ${formatShortDay(workout.day)}`
  if (workout.status !== 'done') name += `, ${STATUS_LABELS[workout.status].toLowerCase()}`
  if (facts.length === 0) return name
  return `${name}: ${facts.map((fact) => `${fact.label.toLowerCase()} ${fact.value}`).join(', ')}`
}

/** How a workout went, when it was not simply done: words and an icon, never a button's look. */
export function StatusNote({ workout }: { workout: Workout }) {
  if (workout.status === 'done') return null
  const Icon = workout.status === 'skipped' ? Ban : Shuffle
  return (
    <span className="inline-flex items-center gap-1 py-1 text-sm font-medium whitespace-nowrap text-ink-soft">
      <Icon className="size-4 shrink-0" aria-hidden />
      {STATUS_LABELS[workout.status]}
    </span>
  )
}

export function WorkoutCard({
  workout,
  timeZone,
  onOpen,
}: {
  workout: Workout
  timeZone?: string | null
  onOpen: () => void
}) {
  const facts = workoutFacts(workout, timeZone)
  const done = performed(workout)
  return (
    <button
      type="button"
      aria-label={cardName(workout, facts)}
      onClick={onOpen}
      className={cx(
        'grid min-h-12 w-full gap-2 rounded-2xl border bg-surface px-3.5 py-2.5 text-left transition-colors hover:border-accent',
        done ? 'border-line' : 'border-dashed border-ink-faint',
      )}
    >
      <span className="flex min-w-0 items-center gap-2">
        <DayMark mark={done ? 'done' : 'skipped'} />
        <span className={cx('min-w-0 flex-1 truncate font-medium', !done && 'text-ink-soft')}>
          {workout.title}
        </span>
        <span className="shrink-0 text-sm text-ink-soft">{formatShortDay(workout.day)}</span>
      </span>
      {(facts.length > 0 || workout.status !== 'done') && (
        <span className="flex min-w-0 flex-wrap items-center gap-1">
          <StatusNote workout={workout} />
          {facts.map((fact) => (
            <Chip key={fact.key} icon={FACT_ICONS[fact.key]} className="px-2 py-0.5">
              {chipText(fact)}
            </Chip>
          ))}
        </span>
      )}
    </button>
  )
}
