// How to stretch a recipe that falls short: what is at home of each thing it suggests. It only
// reads the pantry: stretching never takes from it nor adds to the shopping list.
import type { Ingredient, PantryItem } from '../../api/client'
import { formatAmount } from './amounts'

/** A name as the pantry remembers it: lower case, single spaces (as the API's `name_key`). */
export function nameKey(name: string): string {
  return name.toLowerCase().split(/\s+/).filter(Boolean).join(' ')
}

const unitKey = (unit: string) => unit.trim().toLowerCase()

/** What the pantry has of `item`: in its unit first, then in another (never converted). */
export function atHome(item: Ingredient, pantry: readonly PantryItem[]): string {
  const same = pantry.filter((stock) => nameKey(stock.name) === nameKey(item.name))
  const unit = unitKey(item.unit ?? '')
  const match = same.find((stock) => unitKey(stock.unit ?? '') === unit) ?? same[0]
  if (!match) return 'No hay en la despensa'
  if (match.quantity == null) return 'Hay en la despensa'
  if (match.quantity === 0) return 'Se ha acabado'
  return `En la despensa: ${formatAmount(match.quantity, match.unit ?? '')}`
}

/** "40 g" (for one more serving), or "al gusto". */
export function stretchAmount(item: Ingredient): string {
  return item.quantity == null ? 'al gusto' : formatAmount(item.quantity, item.unit ?? '')
}
