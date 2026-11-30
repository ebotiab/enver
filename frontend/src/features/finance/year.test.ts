import { describe, expect, it } from 'vitest'

import { figure, monthName, yearFromParam } from './year'

// Intl separates the amount from the symbol with a no-break space.
const plain = (text: string | null) => text?.replace(/\u00a0/g, ' ') ?? null

describe('the year', () => {
  it('takes the year from the URL only when it is one', () => {
    expect(yearFromParam(null, 2026)).toBe(2026)
    expect(yearFromParam('2025', 2026)).toBe(2025)
    expect(yearFromParam('25', 2026)).toBe(2026)
    expect(yearFromParam('dos mil', 2026)).toBe(2026)
    expect(yearFromParam('0000', 2026)).toBe(2026)
  })

  it('names each month', () => {
    expect(monthName('2026-01')).toBe('Enero')
    expect(monthName('2026-09')).toBe('Septiembre')
  })

  it('leaves a figure the API does not have empty, and keeps a real zero', () => {
    expect(figure(null, 'EUR')).toBeNull()
    expect(plain(figure(0, 'EUR'))).toBe('0,00 €')
    expect(plain(figure(123456, 'EUR'))).toBe('1.234,56 €')
  })
})
