// Plain logic of copying a menu: from another week, to the next one, or from a template.
import type { Meal } from '../../api/client'
import { statusOf } from '../../api/errors'
import { isoWeekday } from '../../lib/dates'
import { toast } from '../../ui/toast'
import type { Slot } from './slots'

/** A meal by day of the week (0 Monday … 6 Sunday) and slot: what a copy moves. */
export type Placed = { weekday: number; slot: Slot }

/** The days of the week, 0 Monday … 6 Sunday. */
export const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6] as const

export const WEEKDAY_NAMES = [
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
  'Domingo',
] as const

const AND = new Intl.ListFormat('es', { type: 'conjunction' })

/** A week's meals placed by day of the week. */
export function placed(meals: readonly Meal[]): (Meal & Placed)[] {
  return meals.map((meal) => ({ ...meal, weekday: isoWeekday(meal.day) - 1 }))
}

/** How many meals the origin has on each day of the week. */
export function countByWeekday(source: readonly Placed[]): number[] {
  return WEEKDAYS.map((weekday) => source.filter((meal) => meal.weekday === weekday).length)
}

/**
 * The chosen days on which the copy would replace a meal already planned: the destination has
 * one in a slot the origin fills. Meals in slots the origin leaves empty are kept, so they do
 * not count. In the order of the week.
 */
export function clashingDays(
  source: readonly Placed[],
  target: readonly Placed[],
  days: readonly number[],
): number[] {
  const taken = new Set(target.map((meal) => `${meal.weekday}|${meal.slot}`))
  return WEEKDAYS.filter(
    (weekday) =>
      days.includes(weekday) &&
      source.some((meal) => meal.weekday === weekday && taken.has(`${weekday}|${meal.slot}`)),
  )
}

/** How many meals a copy of the chosen days writes. */
export function copiedCount(source: readonly Placed[], days: readonly number[]): number {
  return source.filter((meal) => days.includes(meal.weekday)).length
}

/** "el lunes y el miércoles": days of the week as they go inside a sentence. */
export function daysPhrase(days: readonly number[]): string {
  return AND.format(days.map((weekday) => `el ${WEEKDAY_NAMES[weekday]!.toLowerCase()}`))
}

/** A failed copy: a 409 means the menu changed since it was read. Other failures toast already. */
export function copyFailed(error: unknown): void {
  if (statusOf(error) === 409) toast('El menú ha cambiado mientras tanto. Vuelve a intentarlo.')
}

/** What a copy says when it is done: "3 comidas copiadas". */
export function copiedMessage(copied: number): string {
  return copied === 1 ? '1 comida copiada.' : `${copied} comidas copiadas.`
}

/** A copy is done: say how much it copied, then close. */
export function finish(copied: number, onDone: () => void): void {
  toast(copiedMessage(copied))
  onDone()
}
