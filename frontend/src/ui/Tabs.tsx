import { cx } from '../lib/cx'

type Props<T extends string> = {
  /** What the tabs switch between, for screen readers: "Vistas de la agenda". */
  label: string
  value: T
  onChange: (value: T) => void
  options: readonly { value: T; label: string }[]
}

/** The views of one screen, side by side. Keep the choice in the URL (`useView`). */
export function Tabs<T extends string>({ label, value, onChange, options }: Props<T>) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className="-mx-4 flex gap-1 overflow-x-auto border-b border-line px-4 sm:mx-0 sm:px-0"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="tab"
          aria-selected={option.value === value}
          onClick={() => onChange(option.value)}
          className={cx(
            '-mb-px border-b-[3px] px-3 py-2.5 font-medium whitespace-nowrap transition-colors',
            option.value === value
              ? 'border-accent text-ink'
              : 'border-transparent text-ink-soft hover:text-ink',
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}
