// Plain logic about recipes: finding them, reading their steps and the ingredient rows of the form.
import type { Ingredient, Recipe } from '../../api/client'
import { parseNumber } from '../../lib/money'
import { quantityInput } from './amounts'
import { SLOT_LABELS, SLOTS, type Slot } from './slots'

const NAMES = new Intl.ListFormat('es', { type: 'conjunction' })

/** Lower case and without accents, so "pure" finds "Puré". */
export function plain(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()
}

export function matchesSearch(name: string, search: string): boolean {
  return plain(name).includes(plain(search))
}

/** The steps of a recipe: one per line, blank lines ignored. */
export function stepsOf(steps: string): string[] {
  return steps
    .split('\n')
    .map((step) => step.trim())
    .filter(Boolean)
}

/** The recipes meant for a slot, and the rest: the order the menu offers them in. */
export function recipesForSlot(
  recipes: readonly Recipe[],
  slot: Slot,
): { suited: Recipe[]; others: Recipe[] } {
  const suits = (recipe: Recipe) => (recipe.meal_types ?? []).includes(slot)
  return { suited: recipes.filter(suits), others: recipes.filter((recipe) => !suits(recipe)) }
}

/** "Comida y cena": the meals a recipe is for, in the order of the day. */
export function mealTypesLabel(types: readonly Slot[]): string {
  const labels = SLOTS.filter((slot) => types.includes(slot)).map((slot, index) =>
    index === 0 ? SLOT_LABELS[slot] : SLOT_LABELS[slot].toLowerCase(),
  )
  return NAMES.format(labels)
}

/** An ingredient row as the form holds it: text, exactly as typed. `id` only keys the row. */
export type IngredientDraft = { id: number; name: string; quantity: string; unit: string }

export function ingredientDraft(id: number, ingredient?: Ingredient): IngredientDraft {
  return {
    id,
    name: ingredient?.name ?? '',
    quantity: quantityInput(ingredient?.quantity),
    unit: ingredient?.unit ?? '',
  }
}

/** What stops a row from being saved. A row left completely empty is fine: it is skipped. */
export function draftProblem(draft: IngredientDraft): 'name' | 'quantity' | null {
  const quantity = draft.quantity.trim()
  if (quantity !== '') {
    const amount = parseNumber(quantity)
    // The API's limits: more than nothing, at most 100 000.
    if (amount === null || amount <= 0 || amount > 100_000) return 'quantity'
  }
  if (draft.name.trim() === '' && (quantity !== '' || draft.unit.trim() !== '')) return 'name'
  return null
}

/** The ingredients to send, or null when a row has a problem. No quantity means "to taste". */
export function readIngredients(drafts: readonly IngredientDraft[]): Ingredient[] | null {
  if (drafts.some((draft) => draftProblem(draft) !== null)) return null
  return drafts
    .filter((draft) => draft.name.trim() !== '')
    .map((draft) => ({
      name: draft.name.trim(),
      quantity: parseNumber(draft.quantity),
      unit: draft.unit.trim(),
    }))
}
