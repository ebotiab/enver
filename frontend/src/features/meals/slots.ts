import type { CSSProperties } from 'react'

import type { Meal } from '../../api/client'

export type Slot = Meal['slot']

/** The meals of a day, in the order they are eaten. */
export const SLOTS: readonly Slot[] = ['breakfast', 'lunch', 'snack', 'dinner']

export const SLOT_LABELS: Record<Slot, string> = {
  breakfast: 'Desayuno',
  lunch: 'Comida',
  snack: 'Merienda',
  dinner: 'Cena',
}

/** What a planned meal is called: its recipe, or its free text. */
export function mealName(meal: Pick<Meal, 'recipe_name' | 'title'>): string {
  return meal.recipe_name ?? meal.title
}

/**
 * `style` that gives an element the colour of a meal of the day as its accent: breakfast, lunch,
 * snack and dinner each have their own (`--slot-*` in index.css). Always next to the slot's name:
 * the colour helps to find it, it is never the only thing that tells it.
 */
export function slotAccent(slot: Slot): CSSProperties {
  return { '--accent': `var(--slot-${slot})` } as CSSProperties
}
