// The pieces every screen is built from: a header, titled sections, and what to show while the
// data loads, when it fails and when there is none yet.
import { TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'

import { cx } from '../lib/cx'
import { Button } from './Button'

export function PageHeader({
  title,
  subtitle,
  children,
}: {
  title: string
  subtitle?: string
  /** Actions, shown on the right. */
  children?: ReactNode
}) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
      <div>
        {subtitle && <p className="text-ink-soft">{subtitle}</p>}
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h1>
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </header>
  )
}

export function Section({
  title,
  action,
  children,
  className,
}: {
  title: string
  action?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={cx('mt-8 first:mt-0', className)}>
      <div className="mb-2 flex min-h-9 items-center justify-between gap-3">
        <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}

/** A flat white surface for a list of rows or a block of content. No shadow: a border is enough. */
export function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cx('rounded-2xl border border-line bg-surface', className)}>{children}</div>
  )
}

/** Nothing here yet: say what goes here and offer the way to add it. */
export function Empty({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-line px-4 py-6 text-center text-ink-soft">
      <p>{children}</p>
      {action && <div className="mt-3 flex justify-center">{action}</div>}
    </div>
  )
}

/** Something the person should know about what the screen shows (a source that failed). */
export function Notice({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <output
      className={cx(
        'flex gap-2 rounded-2xl border border-line bg-surface px-4 py-3 text-sm text-ink-soft',
        className,
      )}
    >
      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
      <span>{children}</span>
    </output>
  )
}

export function Loading() {
  return <output className="block py-10 text-center text-ink-faint">Cargando…</output>
}

export function LoadError({ retry }: { retry?: () => void }) {
  return (
    <div role="alert" className="py-10 text-center">
      <p className="text-ink-soft">No se han podido cargar los datos.</p>
      {retry && (
        <Button variant="outline" size="sm" className="mt-3" onClick={retry}>
          Reintentar
        </Button>
      )}
    </div>
  )
}
