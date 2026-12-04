// A routine on hold, folded to its row: tapping it shows why it is paused, so the reason is one
// tap away without a sentence on the screen. Without a reason there is nothing to open.
import { ChevronDown } from 'lucide-react'
import { useState, type ReactNode } from 'react'

import { cx } from '../../lib/cx'

export function PauseFold({
  note,
  className,
  children,
}: {
  /** Why it is paused, as written in the routine. */
  note: string
  /** The row's layout: a wrapping flex row, where the reason takes a line of its own. */
  className: string
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  if (!note.trim()) return <div className={className}>{children}</div>
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={() => setOpen((shown) => !shown)}
      className={cx(className, 'text-left')}
    >
      {children}
      <ChevronDown
        className={cx('size-5 shrink-0 text-ink-soft transition-transform', open && 'rotate-180')}
        aria-hidden
      />
      {open && (
        <span className="basis-full text-sm whitespace-pre-line text-ink-soft [overflow-wrap:anywhere]">
          {note}
        </span>
      )}
    </button>
  )
}
