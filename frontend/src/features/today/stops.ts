// The day as a line of stops: the events at their time and the meals at theirs, in the order
// they happen. Pure code; DayLine.tsx draws it.
import type { AgendaEvent, Meal, Profile } from '../../api/client'
import { formatTime, isoWeekday } from '../../lib/dates'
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

export type DayRoutine = Profile['day_routine']

/** The routine of a working day counts Monday to Friday; other days the meals keep rough hours. */
export function routineOn(day: string, routine: DayRoutine | undefined): DayRoutine | null {
  return routine && isoWeekday(day) <= 5 ? routine : null
}

/**
 * The stops of a day. With a routine (`routineOn`), a meal with its hour set sits at it and says
 * the hour on its left and which meal it is under its name; the others keep a rough hour.
 */
export function dayStops(
  events: AgendaEvent[],
  meals: Meal[],
  routine: DayRoutine | null = null,
): Stop[] {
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
        // An external calendar's event says which calendar it comes from.
        detail: [event.location, event.external && `De «${event.external.calendar_name}»`]
          .filter(Boolean)
          .join(', '),
      }
    }),
    ...meals.map((meal): Stop => {
      const servings = meal.servings === 1 ? '' : `${meal.servings} raciones`
      const set = routine?.[meal.slot]
      const hour = set ? formatTime(set) : null
      return {
        key: `meal-${meal.id}`,
        area: 'meals',
        time: hour ?? MEAL_TIMES[meal.slot],
        until: null,
        label: hour ?? SLOT_LABELS[meal.slot],
        title: mealName(meal),
        detail: [
          hour ? SLOT_LABELS[meal.slot] : '',
          servings,
          meal.prepared ? 'ya preparado' : '',
          meal.note,
        ]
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

/** Whether a stop has ended at `now` (`HH:MM`). An all-day event never has. */
function isOver(stop: Stop, now: string): boolean {
  return stop.time !== null && (stop.until ?? stop.time) < now
}

/**
 * Where "now" goes on the line at `now` (`HH:MM`): after the run of stops from the start that
 * have ended, or 0 when none has. A stop still going holds it back, even if a later one (a meal
 * inside a long appointment) is over; an all-day event, at the start, neither holds it back nor
 * counts as over.
 */
export function stopsBehind(stops: Stop[], now: string): number {
  let behind = 0
  for (const [index, stop] of stops.entries()) {
    if (stop.time === null) continue
    if (!isOver(stop, now)) break
    behind = index + 1
  }
  return behind
}
