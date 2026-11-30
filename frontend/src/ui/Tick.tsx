import { Check } from 'lucide-react'

type Props = {
  checked: boolean
  onChange: (checked: boolean) => void
  /** What is being ticked, for screen readers: "Renovar el abono". */
  label: string
  disabled?: boolean
}

/** A round tick in the area's colour: tasks, habits, shopping lines. A native checkbox underneath. */
export function Tick({ checked, onChange, label, disabled }: Props) {
  return (
    <span className="relative inline-flex size-7 shrink-0">
      <input
        type="checkbox"
        aria-label={label}
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="peer size-7 cursor-pointer appearance-none rounded-full border-2 border-ink-faint transition-colors checked:border-accent checked:bg-accent hover:border-accent disabled:cursor-not-allowed disabled:opacity-50"
      />
      <Check
        className="pointer-events-none absolute inset-0 m-auto size-4 text-on-accent opacity-0 peer-checked:opacity-100"
        strokeWidth={3}
        aria-hidden
      />
    </span>
  )
}
