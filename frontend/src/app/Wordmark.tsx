/** The name, whose E is the mark: a list of three tasks. Each arm is the line of a task's text
    and starts at an empty "to do" circle in the colour of an area; the stem joins the circles.
    The E is drawn at the capitals' height (0.66em in the display font), on the baseline, with
    strokes as heavy as the bold letters, and "nver" follows as text. `public/icon.svg` repeats
    the same drawing: change them together. */
export function Wordmark() {
  return (
    <span className="inline-flex items-baseline font-display text-2xl font-bold tracking-tight">
      <span className="sr-only">Enver</span>
      <svg
        viewBox="0 0 25 28"
        fill="none"
        className="mr-[0.05em] h-[0.66em] w-[0.59em]"
        aria-hidden
      >
        <path d="M4.1 8.2V9.9M4.1 18.1V19.8" className="stroke-ink" strokeWidth="2.6" />
        <circle cx="4.1" cy="4.1" r="2.8" className="stroke-agenda" strokeWidth="2.6" />
        <circle cx="4.1" cy="14" r="2.8" className="stroke-training" strokeWidth="2.6" />
        <circle cx="4.1" cy="23.9" r="2.8" className="stroke-meals" strokeWidth="2.6" />
        <path
          d="M12.1 4.1H22.7M12.1 14H19.5M12.1 23.9H22.7"
          className="stroke-ink"
          strokeWidth="4.6"
          strokeLinecap="round"
        />
      </svg>
      <span aria-hidden>nver</span>
    </span>
  )
}
