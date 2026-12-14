// Plain logic of cooking mode: the timers a step offers and which later meals the same pot of food
// feeds. How long a timer has left is in `src/lib/countdown.ts`.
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

/** A step cut where it says minutes, so that a view can make them stand out. */
export type StepPart = { text: string; minutes: boolean }

/**
 * The step as written, in pieces: the minutes a timer would count (the same ones as
 * `stepMinutes`) apart from the rest. Joined again, the pieces are the step.
 */
export function stepParts(step: string): StepPart[] {
  const parts: StepPart[] = []
  let from = 0
  for (const match of step.matchAll(MINUTES)) {
    const minutes = Number(match[2] ?? match[1])
    if (minutes <= 0 || minutes > 600) continue
    if (match.index > from) parts.push({ text: step.slice(from, match.index), minutes: false })
    parts.push({ text: match[0], minutes: true })
    from = match.index + match[0].length
  }
  if (from < step.length) parts.push({ text: step.slice(from), minutes: false })
  return parts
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
