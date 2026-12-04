// Guidelines folded to their title: one line each that opens when tapped, so that a long note is
// there when wanted and never fills the screen. Folding never hides one: its title stays in view.
import { ChevronDown, Pin } from 'lucide-react'
import { useState, type ReactNode } from 'react'

import type { Guideline, Routine } from '../../api/client'
import { cx } from '../../lib/cx'
import { routinesLabel } from './guidelines'

/**
 * The line a folded guideline (or several) shows: a pin, its text and a chevron. Folded, the
 * text takes `lines` lines at most (one where room is short); open, it is always read whole.
 */
export function FoldLine({
  open,
  onToggle,
  lines = 1,
  children,
}: {
  open: boolean
  onToggle: () => void
  lines?: 1 | 2
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={onToggle}
      className="flex min-h-10 w-full min-w-0 items-center gap-2 rounded-xl bg-accent-soft px-3 py-1.5 text-left text-base"
    >
      <Pin className="size-4 shrink-0 text-accent" aria-hidden />
      <span
        data-title
        className={cx(
          'min-w-0 flex-1 font-medium',
          open || lines === 2 ? '[overflow-wrap:anywhere]' : 'truncate',
          !open && lines === 2 && 'line-clamp-2',
        )}
      >
        {children}
      </span>
      <ChevronDown
        className={cx('size-5 shrink-0 text-ink-soft transition-transform', open && 'rotate-180')}
        aria-hidden
      />
    </button>
  )
}

/** Each guideline in its own line; tapping one shows what it says and which routines it is for. */
export function GuidelineFolds({
  guidelines,
  routines,
  label,
}: {
  guidelines: Guideline[]
  routines?: Routine[]
  label: string
}) {
  if (guidelines.length === 0) return null
  return (
    <section aria-label={label}>
      <ul className="grid grid-cols-[minmax(0,1fr)] gap-2">
        {guidelines.map((guideline) => (
          <li key={guideline.id}>
            <Fold guideline={guideline} routines={routines} />
          </li>
        ))}
      </ul>
    </section>
  )
}

function Fold({ guideline, routines }: { guideline: Guideline; routines?: Routine[] }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <FoldLine open={open} lines={2} onToggle={() => setOpen((shown) => !shown)}>
        {guideline.title}
      </FoldLine>
      {open && (
        <div className="mt-1 grid gap-1 px-3 pt-1 pb-2 text-sm text-ink-soft [overflow-wrap:anywhere]">
          {guideline.body && <p className="whitespace-pre-line text-ink">{guideline.body}</p>}
          {routines && <p>{routinesLabel(guideline, routines)}</p>}
        </div>
      )}
    </>
  )
}
