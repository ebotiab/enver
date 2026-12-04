// How one routine of a day stands, drawn so that it reads without colour: a filled tick when done,
// a ring when still to do, two bars when on hold, a dashed ring when nothing was logged, a cross
// when it was not done and a moon for a day of rest. Not logged is the one past mark that asks
// for something: its dashes are in the area's colour, where a day to come is a plain grey ring. The words are always next to it or in the
// name of what holds it.
import { Check, CircleDashed, Moon, Pause, X } from 'lucide-react'

import { cx } from '../../lib/cx'
import type { Mark } from './week'

const SIZES = { xs: 'size-3', sm: 'size-4', md: 'size-7' }

export function DayMark({ mark, size = 'sm' }: { mark: Mark | 'rest'; size?: keyof typeof SIZES }) {
  const box = cx('flex shrink-0 items-center justify-center rounded-full', SIZES[size])
  const icon = size === 'md' ? 'size-4.5' : size === 'sm' ? 'size-3' : 'size-2.5'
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
          <Pause className={size === 'md' ? 'size-5' : 'size-full'} strokeWidth={2.5} />
        </span>
      )
    case 'missed':
      return (
        <span data-mark={mark} aria-hidden className={cx(box, 'text-accent')}>
          <CircleDashed className={size === 'md' ? 'size-6' : 'size-full'} strokeWidth={3} />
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
