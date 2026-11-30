// How a line of the shopping list reads. The list itself (what the menu needs minus the pantry)
// is computed by the API; nothing here adds or subtracts.
import type { ShoppingLine, ShoppingList } from '../../api/client'
import { formatAmount } from './amounts'

const NAMES = new Intl.ListFormat('es', { type: 'conjunction' })

/** What to buy of a line: "80 g". Empty when no recipe gives an amount ("to taste"). */
export function lineAmount(line: Pick<ShoppingLine, 'to_buy' | 'unit'>): string {
  return line.to_buy === null ? '' : formatAmount(line.to_buy, line.unit)
}

type Detailed = Pick<ShoppingLine, 'recipes' | 'needed' | 'in_pantry' | 'unit' | 'covered'>

/**
 * The muted sentences under a line's name: the recipes that need it, and what the pantry has
 * to do with it ("Necesitas 180 g, tienes 100 g") when it has some or all.
 */
export function lineDetails(line: Detailed): string[] {
  const details: string[] = []
  if (line.recipes.length > 0) details.push(`Para ${NAMES.format(line.recipes)}`)
  const need = line.needed === null ? '' : formatAmount(line.needed, line.unit)
  if (line.covered) {
    // A pantry item without a quantity means "there is some", which covers any amount.
    const have =
      line.in_pantry === null
        ? 'hay en la despensa'
        : `tienes ${formatAmount(line.in_pantry, line.unit)}`
    details.push(need ? `Necesitas ${need}, ${have}` : have.charAt(0).toUpperCase() + have.slice(1))
  } else if (need && line.in_pantry) {
    details.push(`Necesitas ${need}, tienes ${formatAmount(line.in_pantry, line.unit)}`)
  }
  return details
}

/** How much of the list is ticked. Covered lines are not bought, so they do not count. */
export function shoppingProgress(list: Pick<ShoppingList, 'lines' | 'extras'>): {
  bought: number
  total: number
} {
  const items = [...list.lines.filter((line) => !line.covered), ...list.extras]
  return { bought: items.filter((item) => item.checked).length, total: items.length }
}
