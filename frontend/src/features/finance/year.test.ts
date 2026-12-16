import { describe, expect, it } from 'vitest'

import {
  chartLabel,
  chartMonths,
  figure,
  monthName,
  saved,
  yearFromParam,
  yearShares,
} from './year'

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

describe('the year in a chart', () => {
  const none = { planned_cents: null, planned_income_cents: null }
  const months = [
    { month: '2026-01', income_cents: null, spent_cents: null, ...none },
    { month: '2026-02', income_cents: 200000, spent_cents: 150000, ...none },
    { month: '2026-03', income_cents: 0, spent_cents: 30000, ...none },
  ]

  it('leaves a month without movements empty, and lets a month end below zero', () => {
    expect(months.map(saved)).toEqual([null, 50000, -30000])
    expect(chartMonths(months)).toEqual([
      { month: '2026-01', label: 'ene', income: null, spent: null, saved: null },
      { month: '2026-02', label: 'feb', income: 200000, spent: 150000, saved: 50000 },
      { month: '2026-03', label: 'mar', income: 0, spent: 30000, saved: -30000 },
    ])
  })

  it('says the chart in words, only for the months with data', () => {
    expect(plain(chartLabel(chartMonths(months), 'EUR'))).toBe(
      'Ingresos, gastos y ahorro de cada mes. ' +
        'febrero: ingresado 2.000,00 €, gastado 1.500,00 €, ahorro 500,00 €. ' +
        'marzo: ingresado 0,00 €, gastado 300,00 €, ahorro -300,00 €',
    )
  })

  it('gives each category its part of the total', () => {
    const filed = [
      { category_id: 1, name: 'Nómina', cents: 300000 },
      { category_id: null, name: 'Sin categoría', cents: 100000 },
    ]
    expect(yearShares(filed).map((each) => each.percent)).toEqual([75, 25])
    expect(yearShares([])).toEqual([])
  })
})
