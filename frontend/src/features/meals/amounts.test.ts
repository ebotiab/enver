import { describe, expect, it } from 'vitest'

import { parseNumber } from '../../lib/money'
import { formatAmount, quantityInput } from './amounts'

describe('formatAmount', () => {
  it('writes the quantity the Spanish way, followed by its unit', () => {
    expect(formatAmount(80, 'g')).toBe('80 g')
    expect(formatAmount(1.5, 'l')).toBe('1,5 l')
  })

  it('leaves out a missing unit', () => {
    expect(formatAmount(2, '')).toBe('2')
  })
})

describe('quantityInput', () => {
  it('is empty when there is no quantity', () => {
    expect(quantityInput(null)).toBe('')
    expect(quantityInput(undefined)).toBe('')
  })

  it('reads back as the same number, also in the thousands', () => {
    for (const quantity of [0, 1.5, 250, 12000]) {
      expect(parseNumber(quantityInput(quantity))).toBe(quantity)
    }
  })
})
