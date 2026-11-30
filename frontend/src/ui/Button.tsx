import type { ButtonHTMLAttributes } from 'react'

import { cx } from '../lib/cx'

type Variant = 'primary' | 'outline' | 'quiet' | 'danger'

const VARIANTS: Record<Variant, string> = {
  // The one main action of a screen or form, in the area's colour.
  primary: 'bg-accent text-on-accent hover:opacity-90',
  outline: 'border border-line bg-surface text-ink hover:border-ink-faint',
  quiet: 'text-ink-soft hover:bg-accent-soft hover:text-ink',
  danger: 'text-danger hover:bg-danger/10',
}

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant
  /** `sm` for actions inside rows; the default is a comfortable touch target. */
  size?: 'sm' | 'md'
}

export function Button({ variant = 'primary', size = 'md', className, type, ...props }: Props) {
  return (
    <button
      type={type ?? 'button'}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-xl font-medium whitespace-nowrap transition-colors disabled:opacity-50',
        size === 'md' ? 'min-h-11 px-4' : 'min-h-9 px-3 text-sm',
        VARIANTS[variant],
        className,
      )}
      {...props}
    />
  )
}

/** A button that is only an icon. `label` is what a screen reader says. */
export function IconButton({
  label,
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cx(
        'inline-flex size-10 shrink-0 items-center justify-center rounded-full text-ink-soft transition-colors hover:bg-accent-soft hover:text-ink disabled:opacity-40',
        className,
      )}
      {...props}
    />
  )
}
