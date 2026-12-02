import { Check } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

type Props = {
  checked: boolean
  onChange: (checked: boolean) => void
  /** What is being ticked, for screen readers: "Renovar el abono". */
  label: string
  disabled?: boolean
}

/** How long a tick shows what was tapped while the server has not confirmed it. */
const PATIENCE_MS = 5000

/**
 * A round tick in the area's colour: tasks, habits, shopping lines. A native checkbox underneath.
 *
 * It answers the tap at once: the new state shows immediately and holds until the data confirms
 * it (the `checked` prop changes) or, if the change failed, until it gives up and shows the
 * truth again.
 */
export function Tick({ checked, onChange, label, disabled }: Props) {
  // What was tapped, and the confirmed state it was tapped over: it only counts while that state
  // is still the confirmed one.
  const [tapped, setTapped] = useState<{ value: boolean; over: boolean } | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  // Confirmed: from here on only the data speaks. Without this, a change that was shown at once
  // and then refused would keep showing as tapped until the patience ran out.
  if (tapped && tapped.value === checked) setTapped(null)
  const shown = tapped && tapped.over === checked ? tapped.value : checked

  return (
    <span className="relative inline-flex size-7 shrink-0">
      <input
        type="checkbox"
        aria-label={label}
        checked={shown}
        disabled={disabled}
        onChange={(event) => {
          setTapped({ value: event.target.checked, over: checked })
          clearTimeout(timer.current)
          timer.current = setTimeout(() => setTapped(null), PATIENCE_MS)
          onChange(event.target.checked)
        }}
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
