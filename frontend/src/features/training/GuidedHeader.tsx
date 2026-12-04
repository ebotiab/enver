// The top of the guided workout: the list of exercises, the routine's name, the time since it
// started, the way out, a segment per exercise and the guidelines in force for the routine, folded
// into one line.
import { Clock, ListChecks, X } from 'lucide-react'
import { useEffect, useState } from 'react'

import { $api, type Exercise, type Routine } from '../../api/client'
import { formatCountdown } from '../../lib/countdown'
import { cx } from '../../lib/cx'
import { today } from '../../lib/dates'
import { IconButton } from '../../ui/Button'
import { elapsed, exercisesDone, progress, type ExerciseState, type GuidedSession } from './guided'
import { FoldLine } from './GuidelineFolds'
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
      <FoldLine open={open} onToggle={() => setOpen((shown) => !shown)}>
        {found.map((guideline) => guideline.title).join(' · ')}
      </FoldLine>
      {open && <GuidelineNotes guidelines={found} label="Indicaciones de esta rutina" />}
    </div>
  )
}

/** The top of the screen; during the workout only, all but the name and the way out. */
export function GuidedTop({
  routine,
  session,
  exercises,
  index,
  states,
  onList,
  onClose,
}: {
  routine: Routine
  session: GuidedSession
  exercises: readonly Exercise[]
  /** The exercise on screen. */
  index: number
  states: readonly { state: ExerciseState }[]
  onList: () => void
  onClose: () => void
}) {
  const going = session.endedAt === null
  const sets = progress(session, exercises)
  return (
    <header className="grid grid-cols-[minmax(0,1fr)] gap-2">
      <div className="flex items-center gap-2">
        {going && exercises.length > 0 && (
          <IconButton label="Lista de ejercicios" onClick={onList} className="-ml-2">
            <ListChecks className="size-6" aria-hidden />
          </IconButton>
        )}
        <p className="min-w-0 flex-1 truncate text-base font-medium">{routine.name}</p>
        {/* The summary shows the time itself. */}
        {going && <Elapsed session={session} />}
        <IconButton label="Salir" onClick={onClose} className="-mr-2">
          <X className="size-6" aria-hidden />
        </IconButton>
      </div>
      {going && exercises.length > 0 && (
        <Segments
          states={states.map((one, place) =>
            place === index && one.state !== 'done' ? 'current' : one.state,
          )}
          label={`Ejercicio ${index + 1} de ${exercises.length}, ${sets.done} de ${sets.total} series`}
          done={exercisesDone(session, exercises)}
        />
      )}
      {going && <GuidelinesLine routine={routine} />}
    </header>
  )
}
