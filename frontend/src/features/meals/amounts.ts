import { formatNumber } from '../../lib/money'

/** A quantity with its unit: "80 g", "1,5 l", or just "2" when there is no unit. */
export function formatAmount(quantity: number, unit: string): string {
  const number = formatNumber(quantity)
  return unit ? `${number} ${unit}` : number
}

/**
 * A quantity as text for an input: 1.5 → "1,5", nothing → "". Unlike `formatNumber` it never
 * groups thousands, which `parseNumber` would read back as decimals ("12.000").
 */
export function quantityInput(quantity: number | null | undefined): string {
  return quantity == null ? '' : String(quantity).replace('.', ',')
}
