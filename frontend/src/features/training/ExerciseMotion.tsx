// How an exercise moves, in pictures: the guided workout's big picture, which alternates the two
// positions of the catalog, and the still frames of an exercise's card. Every picture is shown
// whole (never cropped, never stretched) over a blurred copy of itself, so a tall one and a wide
// one fill the same frame and the frame never changes size while they load or alternate.
//
// The two pictures are not called start and end: in a few exercises of the catalog the first one
// is the end of the movement (docs/exercise-catalog.md).
import { Dumbbell, Pause } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'

import { cx } from '../../lib/cx'

/** How long each position stays before the other one. */
const ALTERNATE_MS = 1400

function prefersReducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
}

/** A picture whole over its blurred copy, filling its frame (`absolute inset-0`). */
function Whole({
  src,
  shown = true,
  onError,
}: {
  src: string
  shown?: boolean
  /** The picture did not load: the frame shows the neutral sign instead of a broken image. */
  onError: (src: string) => void
}) {
  return (
    <span
      aria-hidden
      className={cx(
        'absolute inset-0 motion-safe:transition-opacity motion-safe:duration-300',
        shown ? 'opacity-100' : 'opacity-0',
      )}
    >
      <img
        src={src}
        alt=""
        decoding="async"
        onError={() => onError(src)}
        className="absolute inset-0 size-full scale-125 object-cover opacity-60 blur-md"
      />
      <img
        src={src}
        alt=""
        decoding="async"
        onError={() => onError(src)}
        className="absolute inset-0 size-full object-contain"
      />
    </span>
  )
}

/** The neutral sign of an exercise without a picture: not linked, or the catalog not there. */
function NoPicture({ aside = false }: { aside?: boolean }) {
  return (
    <span
      className={cx(
        'absolute inset-0 flex items-center text-ink-faint',
        // Beside the card's button, not under it, in a short frame.
        aside ? 'justify-start pl-6' : 'justify-center',
      )}
    >
      <Dumbbell className="size-10" aria-hidden />
      <span className="sr-only">Sin foto</span>
    </span>
  )
}

type MotionProps = {
  /** The pictures to alternate (`motionPictures`); none shows the neutral sign. */
  pictures: string[]
  /** Smaller, for an exercise that is not linked to the catalog and so never has a picture. */
  compact?: boolean
  /** Laid over the picture's corner: the button of the exercise's card. */
  children?: ReactNode
}

/**
 * The big picture of the guided workout. Two pictures take turns by themselves until a tap stops
 * them; once stopped, a tap shows the other one. With reduced motion asked for, they never move
 * by themselves: a tap changes the picture.
 */
export function ExerciseMotion({ pictures: asked, compact = false, children }: MotionProps) {
  const [playing, setPlaying] = useState(() => !prefersReducedMotion())
  const [shown, setShown] = useState(0)
  const [failed, setFailed] = useState<readonly string[]>([])
  const pictures = asked.filter((src) => !failed.includes(src))
  const alternates = pictures.length > 1
  const fail = (src: string) =>
    setFailed((before) => (before.includes(src) ? before : [...before, src]))

  useEffect(() => {
    if (!alternates || !playing) return
    const interval = window.setInterval(() => setShown((place) => 1 - place), ALTERNATE_MS)
    return () => window.clearInterval(interval)
  }, [alternates, playing])

  return (
    <div
      className={cx(
        'relative w-full shrink-0 overflow-hidden rounded-2xl bg-line',
        // As tall as the screen leaves room for, from a strip to the whole 4:3 of the width:
        // at 375×667 the name, the plan, four sets and the bottom bar take the other 520 px.
        compact ? 'h-20' : 'aspect-[4/3] max-h-[max(7rem,calc(100dvh-32.5rem))]',
      )}
    >
      {pictures.length === 0 ? (
        <NoPicture aside={compact} />
      ) : (
        pictures.map((src, place) => (
          <Whole key={src} src={src} shown={place === shown % pictures.length} onError={fail} />
        ))
      )}
      {alternates && !playing && (
        // Stopped by a tap: a small sign says so.
        <span
          aria-hidden
          className="absolute top-2 left-2 flex size-7 items-center justify-center rounded-full bg-surface text-ink-soft"
        >
          <Pause className="size-3.5" fill="currentColor" />
        </span>
      )}
      {alternates && (
        <button
          type="button"
          aria-label={playing ? 'Detener la foto' : 'Ver la otra foto'}
          onClick={() => {
            if (playing) setPlaying(false)
            else setShown((place) => 1 - place)
          }}
          className="absolute inset-0 size-full cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-accent"
        />
      )}
      {children}
    </div>
  )
}

/** One picture of an exercise's card, still, in a 4:3 frame. */
export function ExerciseStill({ src }: { src: string }) {
  const [failed, setFailed] = useState(false)
  return (
    <span className="relative block aspect-[4/3] w-full overflow-hidden rounded-xl bg-line">
      {failed ? <NoPicture /> : <Whole src={src} onError={() => setFailed(true)} />}
    </span>
  )
}

/** The neutral frame of the exercise list, the size of a small picture. */
export function NoPictureSmall() {
  return (
    <span
      aria-hidden
      className="flex h-12 w-16 shrink-0 items-center justify-center rounded-md bg-line text-ink-faint"
    >
      <Dumbbell className="size-5" />
    </span>
  )
}
