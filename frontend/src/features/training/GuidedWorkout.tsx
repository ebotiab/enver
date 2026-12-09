// Entreno guiado: a routine done at the gym, one exercise at a time on the whole screen. Each set
// is ticked as it is done, with its reps and load already filled in from the last time; the rest
// after it counts down by the clock as a ring that can be made shorter or longer, and rings when it
// is over (GuidedClock.tsx); a set that is a time ("30 s") counts itself and ticks itself. On an
// iPhone the rest can also start the phone's own timer through a shortcut (rest.ts), from the same
// tap that ticks the set: iOS only opens another app from a tap. A set by time ends without a tap,
// so its rest offers a button that starts the phone's timer with what is left, once: never more
// than one trip to Shortcuts per set, and none the person did not ask for. The screen stays on.
// Leaving keeps what was done (guided.ts); finishing shows a summary that saves it in one tap. The
// screen is read at a glance (GuidedExercise.tsx): a picture, the name, a few big numbers and the
// sets; the detail is on the exercise's card, and the list of exercises jumps to any of them.
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'

import { $api, type Routine } from '../../api/client'
import { accent } from '../../app/areas'
import { useSession } from '../../app/session'
import { primeAlarm, ringAlarm } from '../../lib/alarm'
import { secondsLeft } from '../../lib/countdown'
import { today } from '../../lib/dates'
import { openApp } from '../../lib/openApp'
import { useWakeLock } from '../../ui/useWakeLock'
import {
  addSet,
  clearSession,
  deviceStorage,
  doneSets,
  editSet,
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
  tickSet,
  withDetails,
  type GuidedSession,
} from './guided'
import { linkedExercise } from './catalog'
import { ExerciseList } from './ExerciseList'
import { GuidedExercise } from './GuidedExercise'
import { GuidedTop } from './GuidedHeader'
import { useCatalog } from './useCatalog'
import { useFollowNext } from './useFollowNext'
import { GuidedFinish } from './GuidedFinish'
import { GuidedNav } from './GuidedNav'
import { lastTimeSets, type SetDraft } from './progress'
import { RestClock, RestOver, SetClock, SetStart } from './GuidedClock'
import { leave, reopen, restAgo, type RestEnd } from './resume'
import {
  adjustRest,
  isAppleTouch,
  loadPhoneTimer,
  onPhone,
  phoneRestSeconds,
  phoneSlot,
  RING_LATE_MS,
  shortcutName,
  shortcutUrl,
  timedSeconds,
} from './rest'

/** How often "hace 2 min" looks at the clock while it shows: it never lags a minute behind. */
const AGO_EVERY_MS = 5000

/** The time, read only in event handlers and effects, never while rendering. */
function clockNow(): number {
  return Date.now()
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
    return reopen(kept, routine.id, today(), now)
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

  // Before the first paint: the app opened in a rest shows the workout, never the page behind.
  useLayoutEffect(() => {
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
    // Out of sight when it ended (another app, the phone asleep, a tab behind), whether or not the
    // page's timers kept running meanwhile: the screen says how long ago.
    // It rings only when its timer fires on time, whether the page is in sight or behind; never
    // later, on coming back to a page that could not run meanwhile (an iPhone in another app).
    const onTime = time - endsAt < RING_LATE_MS
    if (onTime) ringAlarm(3)
    const late = !onTime || document.visibilityState === 'hidden'
    setRestEnd({ at: endsAt, late })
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
    window.addEventListener('pageshow', update)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', update)
      window.removeEventListener('pageshow', update)
    }
  }, [sayingAgo])
  useEffect(() => {
    if (endsAt === null && countEndsAt === null) return
    const check = () => look()
    const interval = window.setInterval(check, 1000)
    // Back from another app without a reload, or from the browser's page cache.
    document.addEventListener('visibilitychange', check)
    window.addEventListener('pageshow', check)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('pageshow', check)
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

  /** Leave the screen; the rest running, if any, does not bring the person back (resume.ts). */
  function close() {
    saveSession(deviceStorage(), user.id, leave(session))
    onClose()
  }

  function tick(index: number, number: number) {
    primeAlarm()
    const time = clockNow()
    // What a set shows is kept when it is ticked, once the defaults are known.
    const shown = known ? shownIn(index) : undefined
    const next = tickSet(session, exercises, index, number, time, shown)
    // The iPhone's own timer, within this very tap; the rest on screen runs all the same.
    const seconds = phone ? phoneRestSeconds(next, time) : null
    if (phone && seconds !== null) openApp(shortcutUrl(phone, seconds))
    change(seconds !== null ? onPhone(next) : next)
  }

  /** The iPhone's timer for the running rest, with what is left of it, from the button's tap. */
  function restOnPhone() {
    const seconds = phone ? phoneRestSeconds(session, clockNow()) : null
    if (!phone || seconds === null) return
    openApp(shortcutUrl(phone, seconds))
    change(onPhone(session, true), true)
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

  useFollowNext({
    dialogRef: dialog,
    barRef: bar,
    followedAtRef: followedAt,
    index,
    doneHere,
    endedAt: session.endedAt,
  })

  return (
    <dialog
      ref={dialog}
      aria-label={`Entreno: ${routine.name}`}
      tabIndex={-1}
      // A sheet opened from this screen (a card, the list) reports its own closing up the tree.
      onClose={(event) => {
        if (event.target === dialog.current) close()
      }}
      style={accent('training')}
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none bg-paper p-0 text-ink outline-none"
    >
      {/* One column that never grows past the screen: long names truncate instead of widening it. */}
      <div className="mx-auto grid min-h-full max-w-lg grid-cols-[minmax(0,1fr)] grid-rows-[auto_1fr_auto] gap-3 px-4 pt-3 text-lg">
        <GuidedTop
          routine={routine}
          session={session}
          exercises={exercises}
          index={index}
          states={states}
          onList={() => setListing(true)}
          onClose={close}
        />

        {session.endedAt !== null ? (
          <GuidedFinish
            routine={routine}
            session={session}
            sets={doneSets(session, exercises, defaults)}
            done={sets.done}
            total={sets.total}
            onDetails={(details) => setSession((current) => withDetails(current, details))}
            onTried={(saveKey) =>
              setSession((current) => ({ ...current, saveTried: true, saveKey }))
            }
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
                phone={phone ? phoneSlot(session, now) : null}
                onPhone={restOnPhone}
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
