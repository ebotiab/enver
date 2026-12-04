// How one routine of a day stands, drawn so that it reads without colour: a filled tick when done,
// a ring when still to do, two bars when on hold, a dashed ring when nothing was logged, a cross
// when it was not done and a moon for a day of rest. The words are always next to it or in the
// name of what holds it.
import { Check, CircleDashed, Moon, Pause, X } from 'lucide-react'

import { cx } from '../../lib/cx'
import type { Mark } from './week'

const SIZES = { sm: 'size-4', md: 'size-7' }

export function DayMark({ mark, size = 'sm' }: { mark: Mark | 'rest'; size?: 'sm' | 'md' }) {
  const box = cx('flex shrink-0 items-center justify-center rounded-full', SIZES[size])
  const icon = size === 'sm' ? 'size-3' : 'size-4.5'
  switch (mark) {
    case 'done':
      return (
        <span data-mark={mark} aria-hidden className={cx(box, 'bg-accent text-on-accent')}>
          <Check className={icon} strokeWidth={3.5} />
        </span>
      )
    case 'skipped':
      return (
        <span data-mark={mark} aria-hidden className={cx(box, 'bg-line text-ink-soft')}>
          <X className={icon} strokeWidth={3} />
        </span>
      )
    case 'due':
      return (
        <span data-mark={mark} aria-hidden className={cx(box, 'border-2 border-accent')}>
          <span className="size-1/3 rounded-full bg-accent" />
        </span>
      )
    case 'upcoming':
      return <span data-mark={mark} aria-hidden className={cx(box, 'border-2 border-ink-faint')} />
    case 'paused':
      return (
        <span data-mark={mark} aria-hidden className={cx(box, 'text-ink-soft')}>
          <Pause className={size === 'sm' ? 'size-full' : 'size-5'} strokeWidth={2.5} />
        </span>
      )
    case 'missed':
      return (
        <span data-mark={mark} aria-hidden className={cx(box, 'text-ink-soft')}>
          <CircleDashed className={size === 'sm' ? 'size-full' : 'size-6'} strokeWidth={2.5} />
        </span>
      )
    case 'rest':
      return (
        <span data-mark={mark} aria-hidden className={cx(box, 'text-ink-faint')}>
          <Moon className="size-[85%]" strokeWidth={2.25} />
        </span>
      )
  }
}
