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

/** How a recipe answers a search: by its name, by one of its ingredients, or not at all. */
export function searchHit(recipe: Recipe, search: string): 'name' | { ingredient: string } | null {
  if (matchesSearch(recipe.name, search)) return 'name'
  const ingredient = (recipe.ingredients ?? []).find((candidate) =>
    matchesSearch(candidate.name, search),
  )
  return ingredient ? { ingredient: ingredient.name } : null
}

/** A recipe is quick when it says its minutes and they are at most these. */
export const QUICK_MINUTES = 20

/** What the list of recipes is narrowed by: what is typed, a meal of the day, and "quick". */
export type RecipeFilters = { search: string; type: Slot | null; quick: boolean }

export const NO_FILTERS: RecipeFilters = { search: '', type: null, quick: false }

export function isFiltering(filters: RecipeFilters): boolean {
  return filters.search.trim() !== '' || filters.type !== null || filters.quick
}

/**
 * The recipes the filters leave, in the order given. `ingredient` is the one a recipe was found
 * by when its name does not answer the search, so that the list can say why it is there.
 */
export function findRecipes(
  recipes: readonly Recipe[],
  filters: RecipeFilters,
): { recipe: Recipe; ingredient: string | null }[] {
  const found: { recipe: Recipe; ingredient: string | null }[] = []
  for (const recipe of recipes) {
    if (filters.type !== null && !(recipe.meal_types ?? []).includes(filters.type)) continue
    if (filters.quick && (recipe.minutes == null || recipe.minutes > QUICK_MINUTES)) continue
    const hit = searchHit(recipe, filters.search)
    if (hit === null) continue
    found.push({ recipe, ingredient: hit === 'name' ? null : hit.ingredient })
  }
  return found
}

const count = (amount: number, one: string, many: string) =>
  amount === 0 ? `sin ${many}` : `${amount} ${amount === 1 ? one : many}`

/** "6 ingredientes · 4 pasos": how much of a recipe is written down, for its row in the list. */
export function recipeFacts(recipe: Pick<Recipe, 'ingredients' | 'steps'>): string {
  const ingredients = count((recipe.ingredients ?? []).length, 'ingrediente', 'ingredientes')
  const steps = count(stepsOf(recipe.steps ?? '').length, 'paso', 'pasos')
  return `${ingredients.charAt(0).toUpperCase()}${ingredients.slice(1)} · ${steps}`
}

/** The steps of a recipe: one per line, blank lines ignored. */
export function stepsOf(steps: string): string[] {
  return steps
    .split('\n')
    .map((step) => step.trim())
    .filter(Boolean)
}

/** A recipe a search found, and the ingredient it was found by when its name does not answer. */
export type Found = { recipe: Recipe; ingredient: string | null }

/**
 * What the menu offers to plan a slot with: the recipes that answer what is typed (all of them
 * when nothing is), the ones meant for that slot apart, to go first.
 */
export function recipesToPlan(
  recipes: readonly Recipe[],
  slot: Slot,
  search: string,
): { suited: Found[]; others: Found[] } {
  const found = findRecipes(recipes, { ...NO_FILTERS, search })
  const suits = ({ recipe }: Found) => (recipe.meal_types ?? []).includes(slot)
  return { suited: found.filter(suits), others: found.filter((hit) => !suits(hit)) }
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
