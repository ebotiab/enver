// Money is an integer number of cents everywhere; these turn it into text and back.

const LOCALE = 'es-ES'

/** "1.234,56 €". With `whole`, without cents: "1.235 €". */
export function formatMoney(cents: number, currency = 'EUR', whole = false): string {
  return new Intl.NumberFormat(LOCALE, {
    style: 'currency',
    currency,
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
    useGrouping: 'always',
  }).format(cents / 100)
}

/**
 * Cents from what a person types: "12", "12,5", "12.50", "1.234,56", "1 234,56 €".
 * A single separator followed by exactly three digits is a thousands separator ("1.234").
 * Null when it is not an amount.
 */
export function parseMoney(text: string): number | null {
  const cleaned = text.replace(/[\s€$]/g, '')
  if (!/^\d[\d.,]*$/.test(cleaned)) return null
  const lastSeparator = Math.max(cleaned.lastIndexOf(','), cleaned.lastIndexOf('.'))
  let whole = cleaned
  let decimals = ''
  if (lastSeparator !== -1) {
    const tail = cleaned.slice(lastSeparator + 1)
    const separators = cleaned.replace(/\d/g, '')
    const onlyThousands = tail.length === 3 && new Set(separators).size === 1
    if (!onlyThousands) {
      if (tail.length > 2) return null
      whole = cleaned.slice(0, lastSeparator)
      decimals = tail
    }
  }
  whole = whole.replace(/[.,]/g, '')
  if (whole === '') return null
  return Number(whole) * 100 + Number(decimals.padEnd(2, '0') || 0)
}

/** Cents as text for an input: "12,50". */
export function moneyInput(cents: number | null | undefined): string {
  return cents == null ? '' : (cents / 100).toFixed(2).replace('.', ',')
}

/** A plain number the Spanish way, without trailing zeros: 1.5 → "1,5", 200 → "200". */
export function formatNumber(value: number, maximumFractionDigits = 2): string {
  return new Intl.NumberFormat(LOCALE, { maximumFractionDigits }).format(value)
}

/** A number from an input that accepts a decimal comma. Null when empty or not a number. */
export function parseNumber(text: string): number | null {
  const cleaned = text.trim().replace(',', '.')
  if (cleaned === '' || !/^\d+(\.\d+)?$/.test(cleaned)) return null
  return Number(cleaned)
}
