import { describe, expect, it } from 'vitest'

import type { PantryUseLine } from '../../api/client'
import { boughtAmount, reviewedText, takenDetail } from './pantry'

function use(fields: Partial<PantryUseLine>): PantryUseLine {
  return {
    name: 'Arroz',
    unit: 'g',
    quantity: 160,
    in_pantry: null,
    left: null,
    status: 'missing',
    recipes: ['Paella'],
    ...fields,
  }
}

describe('boughtAmount', () => {
  it('offers what was left to buy', () => {
    expect(boughtAmount({ to_buy: 60 })).toBe(60)
  })

  it('offers no amount when the line has none', () => {
    expect(boughtAmount({ to_buy: null })).toBeNull()
    expect(boughtAmount({ to_buy: 0 })).toBeNull()
  })
})

describe('takenDetail', () => {
  it('says what is taken and what is left, in the same unit', () => {
    expect(takenDetail(use({ status: 'used', in_pantry: 500, left: 340 }))).toBe(
      '160 g; quedarán 340 g',
    )
  })

  it('says why the rest is left untouched', () => {
    expect(takenDetail(use({ status: 'missing' }))).toBe('No está en la despensa')
    expect(takenDetail(use({ status: 'other_unit' }))).toBe(
      'En la despensa en otra unidad: no se convierte',
    )
    expect(takenDetail(use({ status: 'to_taste', quantity: null }))).toBe(
      'Al gusto: no hay cantidad que descontar',
    )
    expect(takenDetail(use({ status: 'unmeasured' }))).toBe(
      'En la despensa sin cantidad: se queda igual',
    )
  })
})

describe('reviewedText', () => {
  it('says when the pantry was last reviewed', () => {
    expect(reviewedText(null, '2026-11-30')).toBe('Todavía no la has revisado.')
    expect(reviewedText('2026-11-30T09:00:00+01:00', '2026-11-30')).toBe(
      'Revisada por última vez hoy.',
    )
    expect(reviewedText('2026-11-28T18:00:00+01:00', '2026-11-30')).toBe(
      'Revisada por última vez el 28 nov.',
    )
  })
})
