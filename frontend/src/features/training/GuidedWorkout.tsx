// Entreno guiado: a routine done at the gym, one exercise at a time on the whole screen. Each set
// is ticked as it is done, with its reps and load already filled in from the last time; the rest
// after it counts down by the clock and rings when it is over, and the screen stays on. Leaving
// keeps what was done (guided.ts); finishing shows a summary that saves it in one tap. The screen
// is read at a glance (GuidedExercise.tsx): a picture, the name, a few big numbers and the sets;
// the detail is on the exercise's card, and the list of exercises jumps to any of them.
import { ChevronLeft, ChevronRight, Flag, ListChecks, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { $api, type Routine } from '../../api/client'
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
  exercisesDone,
  exerciseState,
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
  withDetails,
  type GuidedSession,
} from './guided'
import { linkedExercise } from './catalog'
import { ExerciseList } from './ExerciseList'
import { GuidedExercise } from './GuidedExercise'
import { Elapsed, GuidelinesLine, Segments } from './GuidedHeader'
import { useCatalog } from './useCatalog'
import { GuidedFinish } from './GuidedFinish'
import { lastTimeSets, type SetDraft } from './progress'

/** How long after a tick a change of the bottom bar's height still follows the next set. */
const FOLLOW_MS = 2000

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
  const [listing, setListing] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const bar = useRef<HTMLElement>(null)
  const catalog = useCatalog()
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
    if (element && !element.open) {
      element.showModal()
      // The screen itself, not its first button, so that no ring shows on opening it.
      element.focus()
    }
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
  const doneHere = Math.min(session.done[index] ?? 0, setsIn(session, exercises, index))
  const totalHere = setsIn(session, exercises, index)
  const states = exercises.map((_, place) => ({
    done: Math.min(session.done[place] ?? 0, setsIn(session, exercises, place)),
    total: setsIn(session, exercises, place),
    state: exerciseState(session, exercises, place),
  }))

  // After a tick, the next set in view above the bar at the bottom, which grows with the rest:
  // with five sets or more it would otherwise be hidden behind it. The bar's height is read when
  // scrolling, never taken from an earlier measure, and a change of its height a moment after a
  // tick (the rest appearing or ending) brings the set into view again.
  const followedAt = useRef(0)
  function followNext() {
    const element = bar.current
    const screen = dialog.current
    if (!element || !screen) return
    screen.style.setProperty('--guided-bar', `${element.offsetHeight}px`)
    screen.querySelector('[data-next-set]')?.scrollIntoView({ block: 'nearest' })
  }
  useEffect(() => {
    const element = bar.current
    if (!element) return
    const observer = new ResizeObserver(() => {
      dialog.current?.style.setProperty('--guided-bar', `${element.offsetHeight}px`)
      if (Date.now() - followedAt.current < FOLLOW_MS) followNext()
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [session.endedAt])
  // A new exercise opens at its top; a new tick follows the next set.
  const seen = useRef({ index, done: doneHere })
  useEffect(() => {
    const before = seen.current
    seen.current = { index, done: doneHere }
    if (index !== before.index) {
      followedAt.current = 0
      dialog.current?.scrollTo({ top: 0 })
    } else if (doneHere > before.done) {
      followedAt.current = Date.now()
      followNext()
    }
  }, [index, doneHere])

  return (
    <dialog
      ref={dialog}
      aria-label={`Entreno: ${routine.name}`}
      tabIndex={-1}
      // A sheet opened from this screen (a card, the list) reports its own closing up the tree.
      onClose={(event) => {
        if (event.target === dialog.current) onClose()
      }}
      style={accent('training')}
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none bg-paper p-0 text-ink outline-none"
    >
      {/* One column that never grows past the screen: long names truncate instead of widening it. */}
      <div className="mx-auto grid min-h-full max-w-lg grid-cols-[minmax(0,1fr)] grid-rows-[auto_1fr_auto] gap-3 px-4 pt-3 text-lg">
        <header className="grid grid-cols-[minmax(0,1fr)] gap-2">
          <div className="flex items-center gap-2">
            {session.endedAt === null && exercises.length > 0 && (
              <IconButton
                label="Lista de ejercicios"
                onClick={() => setListing(true)}
                className="-ml-2"
              >
                <ListChecks className="size-6" aria-hidden />
              </IconButton>
            )}
            <p className="min-w-0 flex-1 truncate text-base font-medium">{routine.name}</p>
            {/* The summary shows the time itself. */}
            {session.endedAt === null && <Elapsed session={session} />}
            <IconButton label="Salir" onClick={onClose} className="-mr-2">
              <X className="size-6" aria-hidden />
            </IconButton>
          </div>
          {session.endedAt === null && exercises.length > 0 && (
            <Segments
              states={states.map((one, place) =>
                place === index && one.state !== 'done' ? 'current' : one.state,
              )}
              label={`Ejercicio ${index + 1} de ${exercises.length}, ${sets.done} de ${sets.total} series`}
              done={exercisesDone(session, exercises)}
            />
          )}
          {session.endedAt === null && <GuidelinesLine routine={routine} />}
        </header>

        {session.endedAt !== null ? (
          <GuidedFinish
            routine={routine}
            session={session}
            sets={doneSets(session, exercises, defaults)}
            done={sets.done}
            total={sets.total}
            onDetails={(details) => setSession((current) => withDetails(current, details))}
            onTried={() => setSession((current) => ({ ...current, saveTried: true }))}
            onBack={() => change({ ...session, endedAt: null })}
            onDone={() => {
              clearSession(deviceStorage(), user.id, routine.id)
              onClose()
            }}
          />
        ) : exercise ? (
          <GuidedExercise
            exercise={exercise}
            linked={linkedExercise(catalog.data, exercise.catalog_id)}
            progress={history.data?.[index]}
            sets={shownIn(index)}
            waiting={!known}
            done={doneHere}
            onTick={(number) => tick(index, number)}
            onEdit={(number, edit) =>
              change(editSet(session, exercises, index, number, edit, shownIn(index)))
            }
            onAdd={() => change(addSet(session, index))}
          />
        ) : (
          <p className="text-ink-soft">Esta rutina no tiene ejercicios.</p>
        )}

        {session.endedAt === null && (
          // Always in sight, at the bottom: what is done with the phone in one hand.
          <footer
            ref={bar}
            className="sticky bottom-0 -mx-4 grid gap-3 border-t border-line bg-paper px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
          >
            <RestBar
              rest={restLeft(session, now)}
              rested={rested}
              onSkipRest={() => change(skipRest(session))}
            />
            <nav className="flex gap-3" aria-label="Ejercicios">
              <Button
                variant="outline"
                aria-label="Anterior"
                title="Anterior"
                className="min-h-14 w-14 shrink-0 px-0"
                disabled={index === 0}
                onClick={() => change(goTo(session, exercises, index - 1))}
              >
                <ChevronLeft className="size-7" aria-hidden />
              </Button>
              {exercise && doneHere < totalHere ? (
                <Button
                  className="min-h-14 flex-1 text-xl"
                  onClick={() => tick(index, doneHere + 1)}
                >
                  Marcar serie {doneHere + 1}
                </Button>
              ) : isLast ? (
                // The exercise is done: what comes next is the big button.
                <Button
                  className="min-h-14 flex-1 text-xl"
                  onClick={() => change(finish(session, Date.now()))}
                >
                  Terminar
                </Button>
              ) : (
                <Button
                  className="min-h-14 flex-1 text-xl"
                  onClick={() => change(goTo(session, exercises, index + 1))}
                >
                  Siguiente
                  <ChevronRight className="size-6" aria-hidden />
                </Button>
              )}
              {exercise && doneHere < totalHere && (
                <Button
                  variant="outline"
                  aria-label={isLast ? 'Terminar' : 'Siguiente'}
                  title={isLast ? 'Terminar' : 'Siguiente'}
                  className="min-h-14 w-14 shrink-0 px-0"
                  onClick={() =>
                    change(
                      isLast ? finish(session, Date.now()) : goTo(session, exercises, index + 1),
                    )
                  }
                >
                  {isLast ? (
                    <Flag className="size-6" aria-hidden />
                  ) : (
                    <ChevronRight className="size-7" aria-hidden />
                  )}
                </Button>
              )}
            </nav>
          </footer>
        )}
      </div>
      <ExerciseList
        open={listing}
        onClose={() => setListing(false)}
        exercises={exercises}
        catalog={catalog.data}
        current={index}
        sets={states}
        onChoose={(place) => {
          setListing(false)
          change(goTo(session, exercises, place))
        }}
      />
    </dialog>
  )
}

/** The rest that runs after a set, and the word that it is over. */
function RestBar({
  rest,
  rested,
  onSkipRest,
}: {
  rest: number
  rested: boolean
  onSkipRest: () => void
}) {
  return (
    <>
      {rest > 0 && (
        <Panel className="flex items-center justify-between gap-3 px-4 py-2">
          <div className="flex items-baseline gap-3">
            <p className="text-base text-ink-soft">Descanso</p>
            <p
              role="timer"
              aria-label={`Descanso: quedan ${formatCountdown(rest)}`}
              className="text-3xl font-semibold tabular-nums"
            >
              {formatCountdown(rest)}
            </p>
          </div>
          <Button variant="outline" className="min-h-11" onClick={onSkipRest}>
            Saltar
          </Button>
        </Panel>
      )}
      {rest === 0 && rested && (
        <p role="alert" className="text-xl font-semibold text-accent">
          Descanso terminado
        </p>
      )}
    </>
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
