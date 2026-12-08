// The clocks of the guided workout, in the bar at the bottom where the thumb is: the rest after a
// set as a ring that empties with the time in big figures and three buttons (−15 s, +15 s, Saltar),
// with, where the iPhone's timer can be started for it, a small fourth after «Saltar»; the word
// that it is over, and the count of a set that is a time ("30 s"). Read from arm's length between
// sets: nothing to read but the time.
import { BellRing, Check, Play, Smartphone } from 'lucide-react'
import type { ReactNode } from 'react'

import { formatCountdown } from '../../lib/countdown'
import { cx } from '../../lib/cx'
import { Button } from '../../ui/Button'
import { REST_STEP_SECONDS, agoText } from './rest'

/**
 * The ring's geometry, in the units of its drawing (it is drawn at 120 px): a thin stroke, so that
 * the figures have room inside it.
 */
const RADIUS = 57
const STROKE = 6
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
      {/* The figures in the very middle, the word under them: neither touches the stroke. */}
      <span aria-hidden className="absolute inset-0 flex items-center justify-center">
        <span
          className={cx(
            'leading-none font-semibold tracking-tighter tabular-nums',
            time.length > 4 ? 'text-[1.75rem]' : 'text-[2.5rem]',
          )}
        >
          {time}
        </span>
      </span>
      <span
        aria-hidden
        className="absolute inset-x-0 top-[calc(50%+1.375rem)] text-center text-[0.625rem] leading-none font-semibold tracking-wide text-ink-soft uppercase"
      >
        {word}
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
  phone = null,
  onPhone,
}: {
  left: number
  /** The whole rest, in seconds: what a full ring is. */
  span: number
  onMove: (seconds: number) => void
  onSkip: () => void
  /**
   * The iPhone's timer, when the tap that started the rest could not start it (a set by time ends
   * by itself): a phone at the end of «Saltar»'s row, then the same button done until the rest
   * ends, so that «Saltar» never moves within a rest and a second tap there does nothing.
   */
  phone?: 'offer' | 'done' | null
  /** Starts the iPhone's timer with what is left. */
  onPhone?: () => void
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
        <div className="col-span-2 flex gap-3">
          <Button variant="outline" className="min-h-12 flex-1 text-lg" onClick={onSkip}>
            Saltar
          </Button>
          {phone && (
            <Button
              variant="outline"
              className="min-h-12 w-14 shrink-0 px-0 disabled:opacity-100"
              aria-label="Temporizador del iPhone"
              title="Temporizador del iPhone"
              disabled={phone === 'done'}
              onClick={onPhone}
            >
              <span aria-hidden className="relative">
                <Smartphone className={cx('size-6', phone === 'done' && 'opacity-50')} />
                {phone === 'done' && (
                  <Check
                    strokeWidth={3}
                    className="absolute -right-1.5 -bottom-1 size-3.5 rounded-full bg-paper text-accent"
                  />
                )}
              </span>
            </Button>
          )}
        </div>
      </div>
    </section>
  )
}

/**
 * The rest is over: a state, not a control. The ring, full and quiet with a bell in it, and the
 * words beside it in the area's colour; how long ago when it ended out of sight. `compact` is the
 * words alone, beside the ring of a set by time, where «Empezar» is the one filled block.
 */
export function RestOver({ ago, compact = false }: { ago: number | null; compact?: boolean }) {
  const words = (
    <p
      className={cx(
        'min-w-0 leading-tight font-semibold text-accent',
        compact ? 'text-lg' : 'text-2xl',
      )}
    >
      Descanso terminado
      {ago !== null && (
        <span className={cx('block font-medium text-ink-soft', compact ? 'text-sm' : 'text-base')}>
          {' '}
          {agoText(ago)}
        </span>
      )}
    </p>
  )
  if (compact) {
    return (
      <div role="alert" className="flex min-w-0 items-center gap-2">
        <BellRing className="size-6 shrink-0 text-accent" aria-hidden />
        {words}
      </div>
    )
  }
  return (
    <div role="alert" className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-4">
      <span
        aria-hidden
        className="flex size-30 shrink-0 items-center justify-center rounded-full border-[6px] border-accent bg-accent-soft"
      >
        <BellRing className="size-11 text-accent" />
      </span>
      {words}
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
