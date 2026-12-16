import type { ReactNode } from 'react'

export type DonutSlice = {
  key: string
  /** How much of the ring it takes, in any unit: only its part of the total matters. */
  value: number
  /** A CSS colour, normally a token: `var(--cat-1)`. */
  colour: string
}

type Props = {
  slices: readonly DonutSlice[]
  /** What the ring says, in words, for whoever cannot see it. */
  label: string
  /** What goes in the middle of the ring. */
  children?: ReactNode
  className?: string
}

const RADIUS = 43
const LENGTH = 2 * Math.PI * RADIUS
/** The space between two slices, in the ring's own units. */
const GAP = 1.6

/**
 * A ring split in parts: how a total is shared out. Plain SVG; the colours come from the caller.
 * The ring never carries the meaning alone: the screen lists the same parts with their names.
 */
export function Donut({ slices, label, children, className }: Props) {
  const drawn = slices.filter((slice) => slice.value > 0)
  const total = drawn.reduce((sum, slice) => sum + slice.value, 0)
  const gap = drawn.length > 1 ? GAP : 0
  // Each slice starts where the ones before it end.
  const arcs = drawn.map((slice, index) => {
    const length = (slice.value / total) * LENGTH
    return {
      ...slice,
      // A sliver stays visible: never thinner than a dot.
      dash: Math.max(length - gap, 0.6),
      offset:
        (drawn.slice(0, index).reduce((sum, before) => sum + before.value, 0) / total) * LENGTH,
    }
  })
  return (
    <div className={className} style={{ position: 'relative' }}>
      <svg viewBox="0 0 100 100" role="img" aria-label={label} className="block size-full">
        <circle cx="50" cy="50" r={RADIUS} fill="none" strokeWidth="9" className="stroke-line" />
        {arcs.map((arc) => (
          <circle
            key={arc.key}
            cx="50"
            cy="50"
            r={RADIUS}
            fill="none"
            strokeWidth="9"
            stroke={arc.colour}
            // The dash and its space make one whole turn, and the offset is kept positive (a
            // turn minus the start): some browsers ignore a negative one.
            strokeDasharray={`${arc.dash} ${LENGTH - arc.dash}`}
            strokeDashoffset={LENGTH - arc.offset}
            transform="rotate(-90 50 50)"
          />
        ))}
      </svg>
      {children && (
        <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
          {children}
        </div>
      )}
    </div>
  )
}
