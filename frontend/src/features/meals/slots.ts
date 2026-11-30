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
