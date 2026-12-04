import type { LucideIcon } from 'lucide-react'

import { cx } from '../lib/cx'
import { Panel } from './Page'

/** The type size that fits a value in half a phone's width: longer values, smaller numbers. */
function sizeFor(value: string): string {
  if (value.length <= 7) return 'text-3xl'
  if (value.length <= 9) return 'text-2xl'
  return 'text-xl leading-9'
}

/** One number of a summary, inside a <dl>: an icon, the number in big and a word under it. */
export function Figure({
  icon: Icon,
  label,
  value,
}: {
  icon: LucideIcon
  label: string
  value: string
}) {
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
