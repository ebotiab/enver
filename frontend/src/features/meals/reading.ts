// Plain logic of a recipe's reading view: the servings it is shown for and what each ingredient
// comes to. Nothing here is saved: the view only shows a recipe.
import type { Ingredient } from '../../api/client'
import { formatNumber } from '../../lib/money'
import { formatAmount } from './amounts'

/** The fewest and the most servings a recipe is shown for (the most is the menu's limit). */
export const MIN_SERVINGS = 0.5
export const MAX_SERVINGS = 50

/**
 * One serving more or less. Below one it goes to a half and no further, and from a half back to
 * one, so that a serving of the person's own (1,5) keeps its half while it moves.
 */
export function stepServings(servings: number, direction: 1 | -1): number {
  if (direction === 1) {
    return servings < 1 ? 1 : Math.min(servings + 1, MAX_SERVINGS)
  }
  return servings <= 1 ? MIN_SERVINGS : Math.max(servings - 1, 1)
}

/** "1 ración", "2 raciones", "1,5 raciones". */
export function servingsLabel(servings: number): string {
  return `${formatNumber(servings)} ${servings === 1 ? 'ración' : 'raciones'}`
}

/** What a recipe asks of an ingredient for some servings; without a quantity, "al gusto". */
export function ingredientAmount(ingredient: Ingredient, servings: number): string {
  return ingredient.quantity == null
    ? 'al gusto'
    : formatAmount(ingredient.quantity * servings, ingredient.unit ?? '')
}
