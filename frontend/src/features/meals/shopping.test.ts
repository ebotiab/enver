import { describe, expect, it } from 'vitest'

import type { ShoppingLine } from '../../api/client'
import { lineAmount, lineDetails, shoppingProgress } from './shopping'

function line(fields: Partial<ShoppingLine> = {}): ShoppingLine {
  return {
    key: 'lentejas|g',
    name: 'Lentejas',
    unit: 'g',
    needed: 180,
    in_pantry: null,
    to_buy: 180,
    covered: false,
    recipes: ['Lentejas con verduras'],
    checked: false,
    section_id: null,
    ...fields,
  }
}

describe('lineAmount', () => {
  it('is what is left to buy, with its unit', () => {
    expect(lineAmount(line({ to_buy: 80 }))).toBe('80 g')
    expect(lineAmount(line({ to_buy: 1.5, unit: 'l' }))).toBe('1,5 l')
    expect(lineAmount(line({ to_buy: 2, unit: '' }))).toBe('2')
  })

  it('is empty for an ingredient without an amount', () => {
    expect(lineAmount(line({ to_buy: null, needed: null }))).toBe('')
  })
})

describe('lineDetails', () => {
  it('names the recipes that need the ingredient', () => {
    expect(lineDetails(line())).toEqual(['Para Lentejas con verduras'])
    expect(lineDetails(line({ recipes: ['Crema', 'Tortilla', 'Guiso'] }))).toEqual([
      'Para Crema, Tortilla y Guiso',
    ])
  })

  it('says what the pantry has when it covers a part', () => {
    expect(lineDetails(line({ in_pantry: 100, to_buy: 80 }))).toEqual([
      'Para Lentejas con verduras',
      'Necesitas 180 g, tienes 100 g',
    ])
  })

  it('does not mention an empty pantry item', () => {
    expect(lineDetails(line({ in_pantry: 0 }))).toEqual(['Para Lentejas con verduras'])
  })

  it('says what the pantry has when it covers everything', () => {
    expect(lineDetails(line({ in_pantry: 250, to_buy: 0, covered: true }))).toEqual([
      'Para Lentejas con verduras',
      'Necesitas 180 g, tienes 250 g',
    ])
  })

  it('says there is some when the pantry gives no quantity', () => {
    expect(lineDetails(line({ to_buy: 0, covered: true, recipes: [] }))).toEqual([
      'Necesitas 180 g, hay en la despensa',
    ])
    expect(lineDetails(line({ needed: null, to_buy: null, covered: true, recipes: [] }))).toEqual([
      'Hay en la despensa',
    ])
  })

  it('gives what the pantry has when the recipe gives no amount', () => {
    expect(
      lineDetails(line({ needed: null, to_buy: null, in_pantry: 3, unit: '', covered: true })),
    ).toEqual(['Para Lentejas con verduras', 'Tienes 3'])
  })
})

describe('shoppingProgress', () => {
  it('counts the ticked lines to buy and the ticked extras, not the covered lines', () => {
    const progress = shoppingProgress({
      lines: [
        line({ checked: true }),
        line({ key: 'arroz|g' }),
        line({ key: 'sal|', covered: true, checked: true }),
      ],
      extras: [
        { id: 1, name: 'Papel de cocina', checked: true, section_id: null },
        { id: 2, name: 'Pilas', checked: false, section_id: null },
      ],
    })
    expect(progress).toEqual({ bought: 2, total: 4 })
  })
})
