// Entreno guiado: a routine done at the gym, one exercise at a time on the whole screen. Each set
// is ticked as it is done, with its reps and load already filled in from the last time; the rest
// after it counts down by the clock as a ring that can be made shorter or longer, and rings when it
// is over (GuidedClock.tsx); a set that is a time ("30 s") counts itself and ticks itself. On an
// iPhone the rest can also start the phone's own timer through a shortcut (rest.ts), from the same
// tap that ticks the set: iOS only opens another app from a tap. The screen stays on. Leaving
// keeps what was done (guided.ts); finishing shows a summary that saves it in one tap. The screen
// is read at a glance (GuidedExercise.tsx): a picture, the name, a few big numbers and the sets;
// the detail is on the exercise's card, and the list of exercises jumps to any of them.
import { ListChecks, X } from 'lucide-react'
import { useEffect, useEffectEvent, useRef, useState } from 'react'

import { $api, type Routine } from '../../api/client'
import { accent } from '../../app/areas'
import { useSession } from '../../app/session'
import { primeAlarm, ringAlarm } from '../../lib/alarm'
import { secondsLeft } from '../../lib/countdown'
import { today } from '../../lib/dates'
import { openApp } from '../../lib/openApp'
import { Button, IconButton } from '../../ui/Button'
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
import { GuidedNav } from './GuidedNav'
import { lastTimeSets, type SetDraft } from './progress'
import { RestClock, RestOver, SetClock, SetStart } from './GuidedClock'
import {
  adjustRest,
  isAppleTouch,
  loadPhoneTimer,
  SEEN_LATE_MS,
  shortcutName,
  shortcutUrl,
  timedSeconds,
} from './rest'

/** How long after a tick a change of the bottom bar's height still follows the next set. */
const FOLLOW_MS = 2000

/** How often "hace 2 min" looks at the clock while it shows: it never lags a minute behind. */
const AGO_EVERY_MS = 5000

/** A rest that ended longer ago than this, found when the screen opens, is not mentioned. */
const FORGET_REST_MS = 3600_000

/** The time, read only in event handlers and effects, never while rendering. */
function clockNow(): number {
  return Date.now()
}

/** A rest that is over: when it ended, and whether that was out of sight. */
type RestEnd = { at: number; late: boolean }

/** How long ago a rest ended, when that was out of sight; null when it was seen at once. */
function restAgo(end: RestEnd, now: number): number | null {
  return end.late ? Math.max(0, now - end.at) : null
}

/** A set that is a time, counting: which one and when it ends. */
type SetCount = { index: number; number: number; endsAt: number; seconds: number }

type Props = {
  routine: Routine
  /** Leave the screen; what was done stays for the next time. */
  onClose: () => void
}

export function GuidedWorkout({ routine, onClose }: Props) {
  useWakeLock()
  const { user } = useSession()
  const exercises = routine.exercises ?? []
  const [opened] = useState(() => {
    const now = Date.now()
    const kept = loadSession(deviceStorage(), user.id, routine.id, now)
    if (!kept) return { session: startSession(routine.id, today(), now), restEnd: null }
    // A rest that ran out while the screen was closed is simply over: nothing rings for it, and
    // the screen says how long ago, unless it was long ago.
    const { session, ended } = advanceRest(kept, now)
    const at = kept.restEndsAt ?? 0
    const restEnd = ended && now - at < FORGET_REST_MS ? { at, late: true } : null
    return { session, restEnd }
  })
  const [session, setSession] = useState<GuidedSession>(opened.session)
  const [now, setNow] = useState(() => Date.now())
  const [restEnd, setRestEnd] = useState<RestEnd | null>(opened.restEnd)
  const [setCount, setSetCount] = useState<SetCount | null>(null)
  // The iPhone's timer: a setting of this device, read once (Ajustes changes it).
  const [phone] = useState(() => {
    const timer = loadPhoneTimer(deviceStorage())
    return timer.on && isAppleTouch(navigator) ? shortcutName(timer) : null
  })
  const [listing, setListing] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const bar = useRef<HTMLElement>(null)
  // When a set was last ticked: a change of the bar's height soon after follows the next set.
  const followedAt = useRef(0)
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

  // While a rest or a set runs, look at the clock every second and whenever the page comes back
  // to view: a phone that slept or a tab in the background catch up at once.
  const endsAt = session.restEndsAt
  const countEndsAt = setCount?.endsAt ?? null
  const look = useEffectEvent(() => {
    const time = Date.now()
    setNow(time)
    if (setCount && time >= setCount.endsAt) {
      // A set that is a time ticks itself when its time is up, and its rest starts from then.
      const count = setCount
      const shown = known ? shownIn(count.index) : undefined
      setSetCount(null)
      setRestEnd(null)
      ringAlarm()
      followedAt.current = time
      setSession((current) =>
        (current.done[count.index] ?? 0) < count.number
          ? tickSet(current, exercises, count.index, count.number, count.endsAt, shown)
          : current,
      )
      return
    }
    if (endsAt === null || time < endsAt) return
    ringAlarm(3)
    // Out of sight when it ended (another app, the phone asleep, a tab behind), whether or not the
    // page's timers kept running meanwhile: the screen will say how long ago.
    const hidden = document.visibilityState === 'hidden'
    setRestEnd({ at: endsAt, late: hidden || time - endsAt >= SEEN_LATE_MS })
    setSession((current) => (current.restEndsAt === endsAt ? skipRest(current) : current))
  })
  // While it says how long ago a rest ended, that keeps up with the clock, and catches up at once
  // when the page comes back to view.
  const sayingAgo = restEnd?.late === true
  useEffect(() => {
    if (!sayingAgo) return
    const update = () => setNow(Date.now())
    const interval = window.setInterval(update, AGO_EVERY_MS)
    document.addEventListener('visibilitychange', update)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', update)
    }
  }, [sayingAgo])
  useEffect(() => {
    if (endsAt === null && countEndsAt === null) return
    const check = () => look()
    const interval = window.setInterval(check, 1000)
    document.addEventListener('visibilitychange', check)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', check)
    }
  }, [endsAt, countEndsAt])

  /**
   * The session changed by the person. Anything but a number corrected (`keep`) also clears the
   * word that the rest is over and stops a set that was counting.
   */
  function change(next: GuidedSession, keep = false) {
    if (!keep) {
      setRestEnd(null)
      setSetCount(null)
    }
    setNow(clockNow())
    setSession(next)
  }

  function tick(index: number, number: number) {
    primeAlarm()
    const time = clockNow()
    // What a set shows is kept when it is ticked, once the defaults are known.
    const shown = known ? shownIn(index) : undefined
    const next = tickSet(session, exercises, index, number, time, shown)
    // The iPhone's own timer, within this very tap; the rest on screen runs all the same.
    if (phone && next.restEndsAt !== null) {
      openApp(shortcutUrl(phone, (next.restEndsAt - time) / 1000))
    }
    change(next)
  }

  function moveRest(seconds: number) {
    const time = clockNow()
    const moved = adjustRest(session, seconds, time)
    change(moved.session)
    if (moved.ended) setRestEnd({ at: time, late: false })
  }

  function startSet(index: number, number: number, seconds: number) {
    primeAlarm()
    const time = clockNow()
    // The bar grows with the count: the set stays in view above it.
    followedAt.current = time
    change(skipRest(session))
    setSetCount({ index, number, endsAt: time + seconds * 1000, seconds })
  }

  const index = Math.min(session.current, Math.max(0, exercises.length - 1))
  const exercise = exercises[index]
  const isLast = index >= exercises.length - 1
  const sets = progress(session, exercises)
  const doneHere = Math.min(session.done[index] ?? 0, setsIn(session, exercises, index))
  const totalHere = setsIn(session, exercises, index)
  // A set that is a time ("30 s") has its own count, started with a tap.
  const timed = exercise ? timedSeconds(exercise.reps) : null
  const counting = setCount?.index === index ? setCount : null
  const states = exercises.map((_, place) => ({
    done: Math.min(session.done[place] ?? 0, setsIn(session, exercises, place)),
    total: setsIn(session, exercises, place),
    state: exerciseState(session, exercises, place),
  }))

  // After a tick, the next set in view above the bar at the bottom, which grows with the rest:
  // with five sets or more it would otherwise be hidden behind it. The bar's height is read when
  // scrolling, never taken from an earlier measure, and a change of its height a moment after a
  // tick (the rest appearing or ending) brings the set into view again.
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
      // Back to an exercise half done: its next set in view, above the bar.
      if (doneHere > 0) followNext()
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
              change(editSet(session, exercises, index, number, edit, shownIn(index)), true)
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
            {counting ? (
              <SetClock
                number={counting.number}
                left={secondsLeft(counting.endsAt, now)}
                span={counting.seconds}
                onStop={() => setSetCount(null)}
              />
            ) : restLeft(session, now) > 0 ? (
              <RestClock
                left={restLeft(session, now)}
                span={Math.max(restLeft(session, now), session.restSpan ?? 0)}
                onMove={moveRest}
                onSkip={() => change(skipRest(session))}
              />
            ) : timed !== null && doneHere < totalHere ? (
              <SetStart
                number={doneHere + 1}
                seconds={timed}
                over={restEnd && <RestOver compact ago={restAgo(restEnd, now)} />}
                onStart={() => startSet(index, doneHere + 1, timed)}
              />
            ) : (
              restEnd && <RestOver ago={restAgo(restEnd, now)} />
            )}
            <GuidedNav
              first={index === 0}
              last={isLast}
              next={exercise && doneHere < totalHere ? doneHere + 1 : null}
              secondary={timed !== null && restLeft(session, now) === 0}
              onBack={() => change(goTo(session, exercises, index - 1))}
              onTick={(number) => tick(index, number)}
              onForward={() =>
                change(isLast ? finish(session, Date.now()) : goTo(session, exercises, index + 1))
              }
            />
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
