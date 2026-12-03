// Entreno guiado: a routine done at the gym, one exercise at a time on the whole screen. Each set
// is ticked as it is done, with its reps and load already filled in from the last time; the rest
// after it counts down by the clock and rings when it is over, and the screen stays on. Leaving
// keeps what was done (guided.ts); finishing offers to log it with its sets.
import { X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { $api, type Exercise, type ExerciseProgress, type Routine } from '../../api/client'
import { accent } from '../../app/areas'
import { useSession } from '../../app/session'
import { primeAlarm, ringAlarm } from '../../lib/alarm'
import { formatCountdown } from '../../lib/countdown'
import { today } from '../../lib/dates'
import { Button, IconButton } from '../../ui/Button'
import { Panel } from '../../ui/Page'
import { useWakeLock } from '../../ui/useWakeLock'
import {
  addSet,
  advanceRest,
  clearSession,
  deviceStorage,
  doneSets,
  editSet,
  finish,
  goTo,
  loadSession,
  progress,
  restLeft,
  saveSession,
  setsIn,
  setsOf,
  shownSets,
  skipRest,
  startSession,
  tickSet,
  workedMinutes,
  type GuidedSession,
} from './guided'
import { GuidedSets } from './GuidedSets'
import {
  bestLoad,
  lastSessionLabel,
  lastTimeSets,
  type ExerciseSets,
  type SetDraft,
} from './progress'
import { exerciseDetail } from './routine'
import { WorkoutForm } from './WorkoutForm'

/** The time, read only in event handlers and effects, never while rendering. */
function clockNow(): number {
  return Date.now()
}

type Props = {
  routine: Routine
  /** Leave the screen; what was done stays for the next time. */
  onClose: () => void
}

export function GuidedWorkout({ routine, onClose }: Props) {
  useWakeLock()
  const { user } = useSession()
  const exercises = routine.exercises ?? []
  const [session, setSession] = useState<GuidedSession>(() => {
    const now = Date.now()
    const kept = loadSession(deviceStorage(), user.id, routine.id, now)
    // A rest that ran out while the screen was closed is simply over: nothing rings for it.
    return kept ? advanceRest(kept, now).session : startSession(routine.id, today(), now)
  })
  const [now, setNow] = useState(() => Date.now())
  const [rested, setRested] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  // Each exercise's last session, by position. Without a connection, the copy kept on the device;
  // without one either, the plan.
  const history = $api.useQuery(
    'get',
    '/api/routines/{routine_id}/progress',
    { params: { path: { routine_id: routine.id } } },
    { enabled: exercises.length > 0 },
  )
  // Until the last session is known, no load is offered: the plan could ask for more than it.
  const known = !history.isPending
  // For the planned sets: one added beyond them repeats the set before it (shownSets).
  const defaults = exercises.map((exercise, place) => {
    const sets = lastTimeSets(exercise, history.data?.[place]?.last ?? null, setsOf(exercise))
    return known ? sets : sets.map((set) => ({ ...set, load: '' }))
  })
  const shownIn = (place: number) =>
    shownSets(session, exercises, place, defaults[place] ?? ([] as SetDraft[]))

  useEffect(() => {
    const element = dialog.current
    if (element && !element.open) element.showModal()
  }, [])

  useEffect(() => saveSession(deviceStorage(), user.id, session), [session, user.id])

  // While a rest runs, look at the clock every second and whenever the page comes back to view:
  // a phone that slept or a tab in the background catch up at once.
  const endsAt = session.restEndsAt
  useEffect(() => {
    if (endsAt === null) return
    const tick = () => {
      const time = Date.now()
      setNow(time)
      if (time < endsAt) return
      ringAlarm()
      setRested(true)
      setSession((current) => (current.restEndsAt === endsAt ? skipRest(current) : current))
    }
    const interval = window.setInterval(tick, 1000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [endsAt])

  function change(next: GuidedSession) {
    setRested(false)
    setNow(clockNow())
    setSession(next)
  }

  function tick(index: number, number: number) {
    primeAlarm()
    // What a set shows is kept when it is ticked, once the defaults are known.
    const shown = known ? shownIn(index) : undefined
    change(tickSet(session, exercises, index, number, clockNow(), shown))
  }

  const index = Math.min(session.current, Math.max(0, exercises.length - 1))
  const exercise = exercises[index]
  const isLast = index >= exercises.length - 1
  const sets = progress(session, exercises)

  return (
    <dialog
      ref={dialog}
      aria-label={`Entreno: ${routine.name}`}
      onClose={onClose}
      style={accent('training')}
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none bg-paper p-0 text-ink"
    >
      <div className="mx-auto grid min-h-full max-w-lg grid-rows-[auto_1fr_auto] gap-6 px-4 pt-4 pb-8 text-lg">
        <header className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-medium">{routine.name}</p>
            <p className="text-base text-ink-soft">
              {session.endedAt === null && `Ejercicio ${index + 1} de ${exercises.length}, `}
              {sets.done} de {sets.total} series
            </p>
          </div>
          <IconButton label="Salir" onClick={onClose} className="-mr-2">
            <X className="size-6" aria-hidden />
          </IconButton>
        </header>

        {session.endedAt !== null ? (
          <Finish
            routine={routine}
            session={session}
            sets={doneSets(session, exercises, defaults)}
            complete={sets.done === sets.total}
            onBack={() => change({ ...session, endedAt: null })}
            onDone={() => {
              clearSession(deviceStorage(), user.id, routine.id)
              onClose()
            }}
          />
        ) : exercise ? (
          <ExerciseView
            exercise={exercise}
            progress={history.data?.[index]}
            sets={shownIn(index)}
            done={Math.min(session.done[index] ?? 0, setsIn(session, exercises, index))}
            onTick={(number) => tick(index, number)}
            onEdit={(number, edit) =>
              change(editSet(session, exercises, index, number, edit, shownIn(index)))
            }
            onAdd={() => change(addSet(session, index))}
            rest={restLeft(session, now)}
            rested={rested}
            onSkipRest={() => change(skipRest(session))}
          />
        ) : (
          <p className="text-ink-soft">Esta rutina no tiene ejercicios.</p>
        )}

        {session.endedAt === null && (
          <nav className="grid grid-cols-2 gap-3" aria-label="Ejercicios">
            <Button
              variant="outline"
              className="min-h-14 text-lg"
              disabled={index === 0}
              onClick={() => change(goTo(session, exercises, index - 1))}
            >
              Anterior
            </Button>
            {isLast ? (
              <Button
                variant={sets.done === sets.total ? 'primary' : 'outline'}
                className="min-h-14 text-lg"
                onClick={() => change(finish(session, Date.now()))}
              >
                Terminar
              </Button>
            ) : (
              <Button
                variant="outline"
                className="min-h-14 text-lg"
                onClick={() => change(goTo(session, exercises, index + 1))}
              >
                Siguiente
              </Button>
            )}
          </nav>
        )}
      </div>
    </dialog>
  )
}

function ExerciseView({
  exercise,
  progress: history,
  sets,
  done,
  onTick,
  onEdit,
  onAdd,
  rest,
  rested,
  onSkipRest,
}: {
  exercise: Exercise
  progress: ExerciseProgress | undefined
  sets: SetDraft[]
  done: number
  onTick: (number: number) => void
  onEdit: (number: number, change: Partial<SetDraft>) => void
  onAdd: () => void
  rest: number
  rested: boolean
  onSkipRest: () => void
}) {
  const total = sets.length
  // What to do, without the load (on its own line) or the rest (the timer shows it).
  const prescription = exerciseDetail({ ...exercise, load: '', rest_seconds: null })

  return (
    <section className="grid content-start gap-5">
      <div className="grid gap-1">
        <h2 className="font-display text-3xl font-semibold tracking-tight">{exercise.name}</h2>
        {history?.last && (
          <p className="text-base text-ink-soft">{lastSessionLabel(history.last)}</p>
        )}
        {prescription && <p className="text-2xl">{prescription}</p>}
        {exercise.load && <p className="text-xl text-ink-soft">Carga: {exercise.load}</p>}
        {exercise.notes && <p className="whitespace-pre-line text-ink-soft">{exercise.notes}</p>}
      </div>

      <GuidedSets
        sets={sets}
        done={done}
        best={bestLoad(history?.history ?? [])}
        onTick={onTick}
        onEdit={onEdit}
        onAdd={onAdd}
      />

      {done < total ? (
        <Button className="min-h-16 text-xl" onClick={() => onTick(done + 1)}>
          Marcar serie {done + 1}
        </Button>
      ) : (
        <p className="font-medium text-accent">Ejercicio hecho</p>
      )}

      {rest > 0 && (
        <Panel className="flex items-center justify-between gap-3 px-4 py-3">
          <div>
            <p className="text-base text-ink-soft">Descanso</p>
            <p
              role="timer"
              aria-label={`Descanso: quedan ${formatCountdown(rest)}`}
              className="text-4xl font-semibold tabular-nums"
            >
              {formatCountdown(rest)}
            </p>
          </div>
          <Button variant="outline" className="min-h-12" onClick={onSkipRest}>
            Saltar
          </Button>
        </Panel>
      )}
      {rest === 0 && rested && (
        <p role="alert" className="text-2xl font-semibold text-accent">
          Descanso terminado
        </p>
      )}
    </section>
  )
}

function Finish({
  routine,
  session,
  sets,
  complete,
  onBack,
  onDone,
}: {
  routine: Routine
  session: GuidedSession
  /** The sets ticked, to log without writing them down again. */
  sets: ExerciseSets[]
  complete: boolean
  onBack: () => void
  onDone: () => void
}) {
  const [discarding, setDiscarding] = useState(false)
  const minutes = workedMinutes(session)

  return (
    <section className="grid content-start gap-4">
      <h2 className="font-display text-3xl font-semibold tracking-tight">Registrar entreno</h2>
      <p className="text-ink-soft">
        {minutes} min desde que empezaste.{' '}
        {complete ? 'Todas las series hechas.' : 'Quedan series sin marcar.'}
      </p>
      <div className="text-base">
        <WorkoutForm
          routine={routine}
          day={session.day}
          minutes={minutes}
          sets={sets}
          status={complete ? 'done' : 'adapted'}
          onDone={onDone}
        />
      </div>
      <div className="grid grid-cols-2 gap-3 border-t border-line pt-4">
        <Button variant="outline" onClick={onBack}>
          Volver al entreno
        </Button>
        <Button
          variant="danger"
          onClick={() => {
            if (!discarding) return setDiscarding(true)
            onDone()
          }}
        >
          {discarding ? 'Sí, descartar' : 'Descartar'}
        </Button>
      </div>
    </section>
  )
}

/** "Empezar" a routine, or "Seguir" one left half done on this device. */
export function StartButton({
  routine,
  onStart,
  className,
}: {
  routine: Routine
  onStart: (routine: Routine) => void
  className?: string
}) {
  const { user } = useSession()
  const [now] = useState(() => Date.now())
  if ((routine.exercises ?? []).length === 0) return null
  const kept = loadSession(deviceStorage(), user.id, routine.id, now)
  return (
    <Button className={className} onClick={() => onStart(routine)}>
      {kept ? 'Seguir' : 'Empezar'}
    </Button>
  )
}
