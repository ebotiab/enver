import { describe, expect, it } from 'vitest'

import { formatMoney, formatNumber, moneyInput, parseMoney, parseNumber } from './money'

// Intl separates the amount from the symbol with a no-break space.
const plain = (text: string) => text.replace(/ /g, ' ')

describe('money', () => {
  it('formats cents as euros', () => {
    expect(plain(formatMoney(123456))).toBe('1.234,56 €')
    expect(plain(formatMoney(123456, 'EUR', true))).toBe('1.235 €')
    expect(plain(formatMoney(-950))).toBe('-9,50 €')
  })

  it('reads what a person types', () => {
    expect(parseMoney('12')).toBe(1200)
    expect(parseMoney('12,5')).toBe(1250)
    expect(parseMoney('12.50')).toBe(1250)
    expect(parseMoney('1.234,56')).toBe(123456)
    expect(parseMoney('1 234,56 €')).toBe(123456)
    expect(parseMoney('1.234')).toBe(123400)
    expect(parseMoney('0,07')).toBe(7)
  })

  it('refuses what is not an amount', () => {
    expect(parseMoney('')).toBeNull()
    expect(parseMoney('doce')).toBeNull()
    expect(parseMoney('-5')).toBeNull()
    expect(parseMoney('1,2345')).toBeNull()
  })

  it('round-trips through an input', () => {
    expect(moneyInput(1250)).toBe('12,50')
    expect(parseMoney(moneyInput(1250))).toBe(1250)
    expect(moneyInput(null)).toBe('')
  })

  it('handles plain numbers with a decimal comma', () => {
    expect(formatNumber(1.5)).toBe('1,5')
    expect(formatNumber(200)).toBe('200')
    expect(parseNumber('73,4')).toBe(73.4)
    expect(parseNumber('')).toBeNull()
    expect(parseNumber('abc')).toBeNull()
  })
})
