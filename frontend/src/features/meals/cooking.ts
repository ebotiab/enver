// Plain logic of cooking mode: the timers a step offers, how long they have left and which later
// meals the same pot of food feeds.
import type { Meal } from '../../api/client'
import { SLOTS } from './slots'

/** "10 minutos", "5 min", "10-15 minutos" (the longer one counts). Nothing else is a timer. */
const MINUTES = /(\d+)(?:\s*(?:-|–|a)\s*(\d+))?\s*(?:minutos?|mins?)(?![\p{L}])/giu

/** The minutes a step says, in the order it says them: one timer each. Never invents any. */
export function stepMinutes(step: string): number[] {
  return [...step.matchAll(MINUTES)]
    .map((match) => Number(match[2] ?? match[1]))
    .filter((minutes) => minutes > 0 && minutes <= 600)
}

/** Whole seconds left until `endsAt` (a timestamp in ms), never below zero. */
export function secondsLeft(endsAt: number, now: number): number {
  return Math.max(0, Math.ceil((endsAt - now) / 1000))
}

/** "5:00", "0:07", "1:05:00": what a timer shows. */
export function formatCountdown(seconds: number): string {
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const rest = String(seconds % 60).padStart(2, '0')
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`
}

/**
 * The meals planned after `meal` that use the same recipe and are not prepared yet: what a pot
 * cooked for several days also covers. Only what is in `meals` (the week on screen) is looked at.
 */
export function followingMeals(meals: readonly Meal[], meal: Meal): Meal[] {
  if (meal.recipe_id == null) return []
  const place = (candidate: Pick<Meal, 'day' | 'slot'>) =>
    `${candidate.day}|${SLOTS.indexOf(candidate.slot)}`
  return meals
    .filter(
      (candidate) =>
        candidate.recipe_id === meal.recipe_id &&
        !candidate.prepared &&
        place(candidate) > place(meal),
    )
    .toSorted((a, b) => place(a).localeCompare(place(b)))
}
