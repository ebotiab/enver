// The areas of the app. Each one is a "line" with its own colour, which always means the area:
// a screen, a section of the home screen or a row that belongs to it takes that colour as its
// accent (`--accent`, used by buttons, ticks, tabs and the focus ring).
import { CalendarDays, Dumbbell, Sun, Utensils, Wallet, type LucideIcon } from 'lucide-react'
import type { CSSProperties } from 'react'

export type AreaName = 'today' | 'agenda' | 'training' | 'meals' | 'money'

type Area = { name: AreaName; label: string; path: string; color: string; icon: LucideIcon }

export const AREAS: readonly Area[] = [
  { name: 'today', label: 'Hoy', path: '/', color: 'var(--ink)', icon: Sun },
  { name: 'agenda', label: 'Agenda', path: '/agenda', color: 'var(--agenda)', icon: CalendarDays },
  {
    name: 'training',
    label: 'Deporte',
    path: '/deporte',
    color: 'var(--training)',
    icon: Dumbbell,
  },
  { name: 'meals', label: 'Comida', path: '/comida', color: 'var(--meals)', icon: Utensils },
  { name: 'money', label: 'Dinero', path: '/dinero', color: 'var(--money)', icon: Wallet },
]

export function area(name: AreaName): Area {
  return AREAS.find((candidate) => candidate.name === name) as Area
}

/** The area a path belongs to; home for anything else (settings included). */
export function areaOfPath(pathname: string): Area {
  const match = AREAS.find(
    (candidate) => candidate.path !== '/' && pathname.startsWith(candidate.path),
  )
  return match ?? area('today')
}

/** `style` that gives an element and everything inside it an area's colour as accent. */
export function accent(name: AreaName): CSSProperties {
  return { '--accent': area(name).color } as CSSProperties
}
