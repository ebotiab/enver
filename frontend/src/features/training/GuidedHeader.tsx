// The top of the guided workout: the time since it started, a segment per exercise and the
// guidelines in force for the routine, folded into one line.
import { ChevronDown, Clock, Pin } from 'lucide-react'
import { useEffect, useState } from 'react'

import { $api, type Routine } from '../../api/client'
import { formatCountdown } from '../../lib/countdown'
import { cx } from '../../lib/cx'
import { today } from '../../lib/dates'
import { elapsed, type ExerciseState, type GuidedSession } from './guided'
import { GuidelineNotes } from './GuidelineNotes'
import { forRoutine } from './guidelines'

/** The time since the workout started, looked at every second by itself alone. */
export function Elapsed({ session }: { session: GuidedSession }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(interval)
  }, [])
  const seconds = elapsed(session, now)
  return (
    <p className="flex shrink-0 items-center gap-1 text-base text-ink-soft tabular-nums">
      <Clock className="size-4" aria-hidden />
      <span className="sr-only">Tiempo: </span>
      {formatCountdown(seconds)}
    </p>
  )
}

/** One segment per exercise: done, the one on screen, started or still to do. */
export function Segments({
  states,
  label,
  done,
}: {
  states: (ExerciseState | 'current')[]
  label: string
  done: number
}) {
  return (
    <div
      // A segment per exercise, which a native <progress> cannot draw.
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
      role="progressbar"
      aria-label="Progreso"
      aria-valuemin={0}
      aria-valuemax={states.length}
      aria-valuenow={done}
      aria-valuetext={label}
      className="flex gap-1"
    >
      {states.map((state, place) => (
        <span
          // The segments never move: their place is who they are.
          // oxlint-disable-next-line react/no-array-index-key
          key={place}
          data-state={state}
          className={cx(
            'h-1.5 min-w-0 flex-1 rounded-full',
            state === 'done' && 'bg-accent',
            state === 'current' &&
              'bg-accent/60 ring-2 ring-accent ring-offset-1 ring-offset-paper',
            state === 'started' && 'bg-accent/30',
            state === 'pending' && 'bg-line',
          )}
        />
      ))}
    </div>
  )
}

/** The guidelines in force for this routine today, in one line that opens when tapped. */
export function GuidelinesLine({ routine }: { routine: Routine }) {
  const guidelines = $api.useQuery('get', '/api/guidelines')
  const [open, setOpen] = useState(false)
  const [day] = useState(today)
  const found = forRoutine(guidelines.data ?? [], routine.id, day)
  if (found.length === 0) return null
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((shown) => !shown)}
        className="flex min-h-10 items-center gap-2 rounded-xl bg-accent-soft px-3 text-left text-base"
      >
        <Pin className="size-4 shrink-0 text-accent" aria-hidden />
        <span className="min-w-0 flex-1 truncate font-medium">
          {found.map((guideline) => guideline.title).join(' · ')}
        </span>
        <ChevronDown
          className={cx('size-5 shrink-0 text-ink-soft transition-transform', open && 'rotate-180')}
          aria-hidden
        />
      </button>
      {open && <GuidelineNotes guidelines={found} label="Indicaciones de esta rutina" />}
    </div>
  )
}
