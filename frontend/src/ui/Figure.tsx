import type { LucideIcon } from 'lucide-react'

import { cx } from '../lib/cx'
import { Panel } from './Page'

/** The type size that fits a value in half a phone's width: longer values, smaller numbers. */
function sizeFor(value: string): string {
  if (value.length <= 7) return 'text-3xl'
  if (value.length <= 9) return 'text-2xl'
  return 'text-xl leading-9'
}

/**
 * One number of a summary, inside a <dl>: an icon, the number in big and a word under it. Compact,
 * the icon and the word share a line under a smaller number, and the figure is only as wide as it
 * needs (in a wrapping row, several share a line of a phone).
 */
export function Figure({
  icon: Icon,
  label,
  value,
  compact = false,
}: {
  icon: LucideIcon
  label: string
  value: string
  compact?: boolean
}) {
  if (compact) {
    return (
      <Panel className="grid min-w-0 flex-[1_1_auto] gap-0.5 px-2.5 py-1.5">
        <dd className="font-display text-lg leading-6 font-semibold tracking-tight tabular-nums whitespace-nowrap">
          {value}
        </dd>
        <dt className="order-first flex items-center gap-1 text-xs text-ink-soft">
          <Icon className="size-4 shrink-0 text-accent" aria-hidden />
          {label}
        </dt>
      </Panel>
    )
  }
  return (
    <Panel className="grid min-w-0 gap-0.5 px-3 py-2">
      <Icon className="order-1 size-6 text-accent" aria-hidden />
      <dt className="order-3 text-sm text-ink-soft">{label}</dt>
      <dd
        className={cx(
          'order-2 font-display font-semibold tracking-tight tabular-nums whitespace-nowrap',
          sizeFor(value),
        )}
      >
        {value}
      </dd>
    </Panel>
  )
}
