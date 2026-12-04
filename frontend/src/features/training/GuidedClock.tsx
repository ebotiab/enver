// The clocks of the guided workout, in the bar at the bottom where the thumb is: the rest after a
// set as a ring that empties with the time in big figures and three buttons (−15 s, +15 s, Saltar),
// the word that it is over, and the count of a set that is a time ("30 s"). Read from arm's length
// between sets: nothing to read but the time.
import { BellRing, Play } from 'lucide-react'
import type { ReactNode } from 'react'

import { formatCountdown } from '../../lib/countdown'
import { cx } from '../../lib/cx'
import { Button } from '../../ui/Button'
import { REST_STEP_SECONDS, agoText } from './rest'

/** The ring's geometry, in the units of its drawing (it is drawn at 120 px). */
const RADIUS = 52
const STROKE = 10
const AROUND = 2 * Math.PI * RADIUS

/** A ring that empties as `left` goes from `span` to zero, with the time in its middle. */
function Ring({
  left,
  span,
  label,
  word,
  still = false,
}: {
  left: number
  span: number
  label: string
  word: string
  /** A time that is not running yet: a picture, not a timer. */
  still?: boolean
}) {
  const share = span > 0 ? Math.min(1, Math.max(0, left / span)) : 0
  const time = formatCountdown(left)
  return (
    <div role={still ? 'img' : 'timer'} aria-label={label} className="relative size-30 shrink-0">
      <svg viewBox="0 0 120 120" aria-hidden className="size-full -rotate-90">
        <circle
          cx="60"
          cy="60"
          r={RADIUS}
          fill="none"
          strokeWidth={STROKE}
          className="stroke-line"
        />
        <circle
          cx="60"
          cy="60"
          r={RADIUS}
          fill="none"
          strokeWidth={STROKE}
          strokeLinecap="round"
          strokeDasharray={AROUND}
          strokeDashoffset={AROUND * (1 - share)}
          className="stroke-accent transition-[stroke-dashoffset] duration-1000 ease-linear motion-reduce:transition-none"
        />
      </svg>
      <span aria-hidden className="absolute inset-0 flex flex-col items-center justify-center">
        <span
          className={
            time.length > 4
              ? 'text-3xl leading-none font-semibold tabular-nums'
              : 'text-[2.75rem] leading-none font-semibold tracking-tight tabular-nums'
          }
        >
          {time}
        </span>
        <span className="mt-1 text-xs font-medium tracking-wide text-ink-soft uppercase">
          {word}
        </span>
      </span>
    </div>
  )
}

/** The rest running: the ring, and the buttons to make it shorter, longer or skip it. */
export function RestClock({
  left,
  span,
  onMove,
  onSkip,
}: {
  left: number
  /** The whole rest, in seconds: what a full ring is. */
  span: number
  onMove: (seconds: number) => void
  onSkip: () => void
}) {
  return (
    <section
      aria-label="Descanso"
      className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-4"
    >
      <Ring
        left={left}
        span={span}
        label={`Descanso: quedan ${formatCountdown(left)}`}
        word="Descanso"
      />
      <div className="grid grid-cols-2 gap-3">
        <Button
          variant="outline"
          className="min-h-12 px-2 text-lg tabular-nums"
          onClick={() => onMove(-REST_STEP_SECONDS)}
        >
          −{REST_STEP_SECONDS} s
        </Button>
        <Button
          variant="outline"
          className="min-h-12 px-2 text-lg tabular-nums"
          onClick={() => onMove(REST_STEP_SECONDS)}
        >
          +{REST_STEP_SECONDS} s
        </Button>
        <Button variant="outline" className="col-span-2 min-h-12 text-lg" onClick={onSkip}>
          Saltar
        </Button>
      </div>
    </section>
  )
}

/**
 * The rest is over: said in the area's colour, and how long ago when it ended out of sight.
 * `compact` fits it beside a ring, where the words go one under the other.
 */
export function RestOver({ ago, compact = false }: { ago: number | null; compact?: boolean }) {
  return (
    <div
      role="alert"
      className={cx(
        'flex min-w-0 items-center rounded-xl bg-accent text-on-accent',
        compact ? 'min-h-12 gap-2 px-3 py-1' : 'min-h-14 gap-3 px-4 py-2',
      )}
    >
      <BellRing className={cx('shrink-0', compact ? 'size-5' : 'size-7')} aria-hidden />
      <p className={cx('min-w-0 leading-tight font-semibold', compact ? 'text-base' : 'text-xl')}>
        Descanso terminado
        {ago !== null && (
          <span className={cx('block font-medium', compact ? 'text-sm' : 'text-base')}>
            {' '}
            {agoText(ago)}
          </span>
        )}
      </p>
    </div>
  )
}

/** A set that is a time, waiting: its whole time in the ring, and the button that starts it. */
export function SetStart({
  number,
  seconds,
  over,
  onStart,
}: {
  number: number
  seconds: number
  /** The word that the rest before it is over, when it is. */
  over?: ReactNode
  onStart: () => void
}) {
  return (
    <section
      aria-label={`Serie ${number}`}
      className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-4"
    >
      <Ring
        left={seconds}
        span={seconds}
        label={`Serie ${number}: ${formatCountdown(seconds)}`}
        word={`Serie ${number}`}
        still
      />
      <div className="grid gap-3">
        {over}
        <Button className="min-h-12 text-lg" onClick={onStart}>
          <Play className="size-5 fill-current" aria-hidden />
          Empezar
        </Button>
      </div>
    </section>
  )
}

/** A set that is a time, running: the ring, and a button to stop counting it. */
export function SetClock({
  number,
  left,
  span,
  onStop,
}: {
  number: number
  left: number
  span: number
  onStop: () => void
}) {
  return (
    <section
      aria-label={`Serie ${number} en marcha`}
      className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-4"
    >
      <Ring
        left={left}
        span={span}
        label={`Serie ${number}: quedan ${formatCountdown(left)}`}
        word={`Serie ${number}`}
      />
      <Button variant="outline" className="min-h-12 text-lg" onClick={onStop}>
        Parar
      </Button>
    </section>
  )
}
