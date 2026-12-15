import { describe, expect, it } from 'vitest'

import type { PantryItem, PantryUseLine } from '../../api/client'
import { boughtAmount, groupPantry, reviewedText, takenDetail } from './pantry'

function item(name: string, section_id: number | null = null): PantryItem {
  return { id: name.length, name, quantity: null, unit: '', note: '', updated_at: '', section_id }
}

const SECTIONS = [
  { id: 7, name: 'Despensa', position: 1 },
  { id: 3, name: 'Fruta y verdura', position: 0 },
  { id: 9, name: 'Congelados', position: 2 },
]

describe('groupPantry', () => {
  const rice = item('Arroz', 7)
  const oil = item('Aceite de oliva', 7)
  const lemon = item('Limón', 3)
  const salt = item('Sal')

  it('groups by section in the order of the route, with no section last', () => {
    expect(groupPantry([oil, rice, lemon, salt], SECTIONS)).toEqual([
      { id: 3, name: 'Fruta y verdura', items: [lemon] },
      { id: 7, name: 'Despensa', items: [oil, rice] },
      { id: null, name: 'Sin sección', items: [salt] },
    ])
  })

  it('keeps what it is given in its order and leaves empty sections out', () => {
    expect(groupPantry([rice, oil], SECTIONS)).toEqual([
      { id: 7, name: 'Despensa', items: [rice, oil] },
    ])
  })

  it('puts under no section what is filed under a section it does not know', () => {
    expect(groupPantry([item('Hielo', 99), salt], SECTIONS)).toEqual([
      { id: null, name: 'Sin sección', items: [item('Hielo', 99), salt] },
    ])
    expect(groupPantry([rice], [])).toEqual([{ id: null, name: 'Sin sección', items: [rice] }])
  })

  it('finds by name, whatever the case and the accents', () => {
    expect(groupPantry([oil, rice, lemon, salt], SECTIONS, ' LIMON ')).toEqual([
      { id: 3, name: 'Fruta y verdura', items: [lemon] },
    ])
    expect(groupPantry([oil, rice, lemon, salt], SECTIONS, 'a').map((g) => g.items)).toEqual([
      [oil, rice],
      [salt],
    ])
    expect(groupPantry([oil, rice], SECTIONS, 'pan')).toEqual([])
  })
})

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
