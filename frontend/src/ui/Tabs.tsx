import type { LucideIcon } from 'lucide-react'
import { useEffect, useRef } from 'react'

import { cx } from '../lib/cx'

type Props<T extends string> = {
  /** What the tabs switch between, for screen readers: "Vistas de la agenda". */
  label: string
  value: T
  onChange: (value: T) => void
  /**
   * With an icon on every option, the tabs share the width of a phone, each its icon above a
   * short label, so that five fit in 375 px without scrolling; from `sm` up, side by side.
   */
  options: readonly { value: T; label: string; icon?: LucideIcon }[]
}

/**
 * The views of one screen, side by side. Keep the choice in the URL (`useView`). On a narrow
 * screen they scroll sideways, and the open one is always brought into view.
 */
export function Tabs<T extends string>({ label, value, onChange, options }: Props<T>) {
  const icons = options.every((option) => option.icon)
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const open = list.current?.querySelector<HTMLElement>('[aria-selected="true"]')
    // Only the row scrolls: the page stays where it is.
    if (open && list.current) {
      list.current.scrollLeft = Math.max(
        0,
        open.offsetLeft + open.offsetWidth - list.current.clientWidth + 16,
      )
    }
  }, [value])

  return (
    <div
      ref={list}
      role="tablist"
      aria-label={label}
      className={cx(
        'relative -mx-4 flex overflow-x-auto border-b border-line sm:mx-0 sm:gap-1 sm:px-0',
        icons ? 'px-1' : 'gap-1 px-4',
      )}
    >
      {options.map(({ icon: Icon, ...option }) => (
        <button
          key={option.value}
          type="button"
          role="tab"
          aria-selected={option.value === value}
          onClick={() => onChange(option.value)}
          className={cx(
            '-mb-px border-b-[3px] font-medium whitespace-nowrap transition-colors',
            icons
              ? 'flex min-h-12 min-w-0 flex-auto flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-xs sm:flex-none sm:flex-row sm:gap-2 sm:px-3 sm:py-2.5 sm:text-base'
              : 'px-3 py-2.5',
            option.value === value
              ? 'border-accent text-ink'
              : 'border-transparent text-ink-soft hover:text-ink',
          )}
        >
          {Icon && (
            <Icon
              className={cx('size-5 shrink-0', option.value === value && 'text-accent')}
              aria-hidden
            />
          )}
          {option.label}
        </button>
      ))}
    </div>
  )
}
