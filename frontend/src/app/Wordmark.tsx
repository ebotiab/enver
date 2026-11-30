/** The name with its mark: a line with three stops, one per colour. */
export function Wordmark() {
  return (
    <span className="inline-flex items-center gap-2 font-display text-xl font-bold tracking-tight">
      <svg viewBox="0 0 14 28" className="h-6 w-3" aria-hidden>
        <path d="M7 3v22" className="stroke-ink" strokeWidth="2.5" strokeLinecap="round" />
        <circle cx="7" cy="5" r="3.2" className="fill-surface stroke-agenda" strokeWidth="2.4" />
        <circle cx="7" cy="14" r="3.2" className="fill-surface stroke-training" strokeWidth="2.4" />
        <circle cx="7" cy="23" r="3.2" className="fill-surface stroke-meals" strokeWidth="2.4" />
      </svg>
      Enver
    </span>
  )
}
