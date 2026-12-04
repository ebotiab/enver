import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

import { cx } from '../lib/cx'

/** A short fact shown as a token instead of a sentence: "45 min", "5 ejercicios". */
export function Chip({
  icon: Icon,
  tone = 'plain',
  children,
  className,
}: {
  icon?: LucideIcon
  /** `accent` for the one chip that should stand out, in the area's colour. */
  tone?: 'plain' | 'accent'
  children: ReactNode
  className?: string
}) {
  return (
    <span
      className={cx(
        'inline-flex min-w-0 items-center gap-1 rounded-full px-2.5 py-1 text-sm whitespace-nowrap',
        tone === 'accent' ? 'bg-accent-soft font-medium text-accent' : 'bg-paper text-ink-soft',
        className,
      )}
    >
      {Icon && <Icon className="size-4 shrink-0" aria-hidden />}
      {children}
    </span>
  )
}
