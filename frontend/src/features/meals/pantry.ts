// The living pantry: the words of the offers that add what was bought and take what was cooked,
// and of the last review. The rules themselves are the API's (backend/src/enver/pantry.py).
import type { PantryUseLine, ShoppingLine } from '../../api/client'
import { formatDayMonth, toIso, today } from '../../lib/dates'
import { formatAmount } from './amounts'

/** What a bought line offers to add: what was left to buy, or nothing when it has no amount. */
export function boughtAmount(line: Pick<ShoppingLine, 'to_buy'>): number | null {
  return line.to_buy != null && line.to_buy > 0 ? line.to_buy : null
}

/** The sentence under an ingredient of a cooked meal: what is taken, or why nothing is. */
export function takenDetail(line: PantryUseLine): string {
  const amount = line.quantity == null ? '' : formatAmount(line.quantity, line.unit)
  switch (line.status) {
    case 'used':
      return `${amount}; quedarán ${formatAmount(line.left ?? 0, line.unit)}`
    case 'missing':
      return 'No está en la despensa'
    case 'other_unit':
      return `En la despensa en otra unidad: no se convierte`
    case 'to_taste':
      return 'Al gusto: no hay cantidad que descontar'
    case 'unmeasured':
      return 'En la despensa sin cantidad: se queda igual'
  }
}

/** "Revisada hoy", "Revisada el 28 nov", or that it never was. */
export function reviewedText(reviewedAt: string | null, reference: string = today()): string {
  if (reviewedAt === null) return 'Todavía no la has revisado.'
  const day = toIso(new Date(reviewedAt))
  if (day === reference) return 'Revisada por última vez hoy.'
  return `Revisada por última vez el ${formatDayMonth(day, reference)}.`
}
