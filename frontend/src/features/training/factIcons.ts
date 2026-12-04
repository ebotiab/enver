// The icon of each figure of a workout, the same on its card and in its summary.
import {
  Clock,
  Dumbbell,
  Flame,
  HeartPulse,
  ListChecks,
  Timer,
  type LucideIcon,
} from 'lucide-react'

import type { FactKey } from './log'

export const FACT_ICONS: Record<FactKey, LucideIcon> = {
  duration: Timer,
  time: Clock,
  effort: Flame,
  pain: HeartPulse,
  sets: ListChecks,
  kilos: Dumbbell,
}
