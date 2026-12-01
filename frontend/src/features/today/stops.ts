// The day as a line of stops: the events at their time and the meals at theirs, in the order
// they happen. Pure code; DayLine.tsx draws it.
import type { Event, Meal } from '../../api/client'
import { formatTime } from '../../lib/dates'
import { eventKey } from '../agenda/days'
import { mealName, SLOT_LABELS, type Slot } from '../meals/slots'

export type Stop = {
  key: string
  area: 'agenda' | 'meals'
  /** Where it sits on the line, `HH:MM`; null for an all-day event, which comes first. */
  time: string | null
  /** When it ends, if known: a stop is over at its end, or at its time when it has none. */
  until: string | null
  /** What the line says on its left: a clock time, "Todo el día" or the name of the meal. */
  label: string
  title: string
  detail: string
}

/** Roughly when each meal is eaten: enough to place it among the day's events. */
const MEAL_TIMES: Record<Slot, string> = {
  breakfast: '08:00',
  lunch: '14:00',
  snack: '17:30',
  dinner: '21:00',
}

export function dayStops(events: Event[], meals: Meal[]): Stop[] {
  const stops: Stop[] = [
    ...events.map((event): Stop => {
      const time = event.start_time ? formatTime(event.start_time) : null
      return {
        key: `event-${eventKey(event)}`,
        area: 'agenda',
        time,
        until: event.end_time ? formatTime(event.end_time) : null,
        label: time ?? 'Todo el día',
        title: event.title,
        detail: event.location,
      }
    }),
    ...meals.map((meal): Stop => {
      const servings = meal.servings === 1 ? '' : `${meal.servings} raciones`
      return {
        key: `meal-${meal.id}`,
        area: 'meals',
        time: MEAL_TIMES[meal.slot],
        until: null,
        label: SLOT_LABELS[meal.slot],
        title: mealName(meal),
        detail: [servings, meal.prepared ? 'ya preparado' : '', meal.note]
          .filter(Boolean)
          .join(', '),
      }
    }),
  ]
  // All-day first; at the same time, the appointment before the meal.
  return stops.sort(
    (a, b) => (a.time ?? '').localeCompare(b.time ?? '') || a.area.localeCompare(b.area),
  )
}

/** How many stops are already behind at `now` (`HH:MM`). All-day events never are. */
export function stopsBehind(stops: Stop[], now: string): number {
  return stops.filter((stop) => stop.time !== null && (stop.until ?? stop.time) < now).length
}
