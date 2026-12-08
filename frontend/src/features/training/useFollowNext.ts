// After a tick in the guided workout, the next set in view above the bar at the bottom, which grows
// with the rest: with five sets or more it would otherwise be hidden behind it. The bar's height is
// read when scrolling, never taken from an earlier measure, and a change of its height a moment
// after a tick (the rest appearing or ending), or after the screen opens on an exercise half done,
// brings the set into view again.
import { useEffect, useEffectEvent, useRef, type RefObject } from 'react'

/** How long after a tick a change of the bottom bar's height still follows the next set. */
const FOLLOW_MS = 2000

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
  useEffect(() => {
    const element = barRef.current
    if (!element) return
    const observer = new ResizeObserver(() => resized(element.offsetHeight))
    observer.observe(element)
    return () => observer.disconnect()
  }, [barRef, endedAt])
  // A new exercise opens at its top; a new tick follows the next set.
  const seen = useRef({ index, done: doneHere })
  const moved = useEffectEvent(() => {
    const before = seen.current
    seen.current = { index, done: doneHere }
    if (index !== before.index) {
      followedAtRef.current = 0
      dialogRef.current?.scrollTo({ top: 0 })
      // Back to an exercise half done: its next set in view, above the bar.
      if (doneHere > 0) followNext(dialogRef.current, barRef.current)
    } else if (doneHere > before.done) {
      followedAtRef.current = Date.now()
      followNext(dialogRef.current, barRef.current)
    }
  })
  useEffect(() => moved(), [index, doneHere])
  // Opened again on an exercise half done (a reload, the app opened again in a rest, «Seguir»):
  // its next set in view, above the bar, also once the bar has its height.
  const opened = useEffectEvent(() => {
    if (doneHere === 0) return
    followedAtRef.current = Date.now()
    followNext(dialogRef.current, barRef.current)
  })
  useEffect(() => opened(), [])
}
