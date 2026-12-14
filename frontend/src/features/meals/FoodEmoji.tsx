// The drawing next to a meal or a recipe: its emoji, or a neutral mark when it has none, in a
// box of the same size either way so that the names stay aligned.
import { Utensils } from 'lucide-react'

import { cx } from '../../lib/cx'

type Props = {
  /** The emoji to draw; empty for the neutral mark. */
  emoji: string
  /** Its size and look; a small bare box by default. */
  className?: string
}

/** Decoration: the name next to it already says what it is, so it is never read out. */
export function FoodEmoji({ emoji, className = 'size-6 text-xl' }: Props) {
  return (
    <span
      aria-hidden
      data-emoji={emoji}
      className={cx('inline-flex shrink-0 items-center justify-center leading-none', className)}
    >
      {emoji || <Utensils className="size-[0.8em] text-ink-faint" />}
    </span>
  )
}
