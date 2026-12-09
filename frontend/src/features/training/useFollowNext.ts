// After a tick in the guided workout, the next set in view above the bar at the bottom, which grows
// with the rest: with five sets or more it would otherwise be hidden behind it. The bar's height is
// read when scrolling, never taken from an earlier measure, and a change of its height a moment
// after a tick (the rest appearing or ending), after the screen opens on an exercise half done or
// after moving to another exercise, brings the set into view again; so does the exercise growing
// meanwhile (its picture or its last session arriving late). Scrolling by hand stops following.
import { useEffect, useEffectEvent, useRef, type RefObject } from 'react'

/**
 * How long after a tick, a move or opening a change of the bottom bar's height, or of the exercise
 * above it, still follows the next set: long enough for a picture that arrives late.
 */
const FOLLOW_MS = 4000

type Options = {
  dialogRef: RefObject<HTMLDialogElement | null>
  barRef: RefObject<HTMLElement | null>
  /** When a set was last ticked (or a set by time started): the screen sets it too. */
  followedAtRef: RefObject<number>
  /** The exercise on screen and its sets done. */
  index: number
  doneHere: number
  /** The bar exists only while the workout is not finished. */
  endedAt: number | null
}

/** The bar's height on the screen, for the room the sets leave under them, and the next set shown. */
function followNext(screen: HTMLDialogElement | null, bar: HTMLElement | null) {
  if (!bar || !screen) return
  screen.style.setProperty('--guided-bar', `${bar.offsetHeight}px`)
  screen.querySelector('[data-next-set]')?.scrollIntoView({ block: 'nearest' })
}

export function useFollowNext(options: Options) {
  const { dialogRef, barRef, followedAtRef, index, doneHere, endedAt } = options
  const resized = useEffectEvent((height: number) => {
    dialogRef.current?.style.setProperty('--guided-bar', `${height}px`)
    if (Date.now() - followedAtRef.current < FOLLOW_MS)
      followNext(dialogRef.current, barRef.current)
  })
  // The exercise growing (a picture, the last session) follows the next set as the bar does.
  const grew = useEffectEvent(() => {
    if (Date.now() - followedAtRef.current < FOLLOW_MS)
      followNext(dialogRef.current, barRef.current)
  })
  useEffect(() => {
    const element = barRef.current
    const content = dialogRef.current?.firstElementChild
    if (!element) return
    const observer = new ResizeObserver(() => resized(element.offsetHeight))
    observer.observe(element)
    const growing = new ResizeObserver(() => grew())
    if (content) growing.observe(content)
    return () => {
      observer.disconnect()
      growing.disconnect()
    }
  }, [barRef, dialogRef, endedAt])
  // The person scrolling by hand: nothing pulls the screen back to the set until the next tick.
  useEffect(() => {
    const screen = dialogRef.current
    if (!screen) return
    const stop = () => {
      followedAtRef.current = 0
    }
    screen.addEventListener('wheel', stop, { passive: true })
    screen.addEventListener('touchmove', stop, { passive: true })
    return () => {
      screen.removeEventListener('wheel', stop)
      screen.removeEventListener('touchmove', stop)
    }
  }, [dialogRef, followedAtRef])
  // A new exercise opens at its top, its next set in view; a new tick follows the next set.
  const seen = useRef({ index, done: doneHere })
  const moved = useEffectEvent(() => {
    const before = seen.current
    seen.current = { index, done: doneHere }
    if (index !== before.index) {
      // From its top, as little as it takes to show its next set above the bar: the rest's ring
      // makes the bar tall, and on a short phone even the first set would be under it.
      dialogRef.current?.scrollTo({ top: 0 })
      followedAtRef.current = Date.now()
      followNext(dialogRef.current, barRef.current)
    } else if (doneHere > before.done) {
      followedAtRef.current = Date.now()
      followNext(dialogRef.current, barRef.current)
    }
  })
  useEffect(() => moved(), [index, doneHere])
  // Opened, or opened again (a reload, the app opened again in a rest, «Seguir»), also on an
  // exercise not started yet: its next set in view, above the bar, also once the bar has its height.
  const opened = useEffectEvent(() => {
    followedAtRef.current = Date.now()
    followNext(dialogRef.current, barRef.current)
  })
  useEffect(() => opened(), [])
}
