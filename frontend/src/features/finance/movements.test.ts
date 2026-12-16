import { expect, test } from 'vitest'

import type { Transaction } from '../../api/client'
import {
  findMovements,
  isFiltering,
  knownDescriptions,
  lastCategory,
  movementsTotal,
  NO_FILTERS,
  totalLine,
} from './movements'

// Intl separates the amount from the symbol with a no-break space.
const spaces = (text: string) => text.replace(/ /g, ' ')

function movement(
  id: number,
  description: string,
  amount_cents: number,
  kind: Transaction['kind'] = 'expense',
  category_id: number | null = null,
  own_cents = amount_cents,
): Transaction {
  return {
    id,
    day: '2026-11-30',
    description,
    amount_cents,
    kind,
    category_id,
    account: '',
    source: 'manual',
    split_count: null,
    paid_by_me: true,
    settled: false,
    own_cents,
  }
}

const all = [
  movement(6, 'Supermercado El Árbol', 5000, 'expense', 1),
  movement(5, 'Cena compartida', 9000, 'expense', 2, 3000),
  movement(4, 'Devolución supermercado', 1000, 'refund', 1),
  movement(3, 'Nómina', 190000, 'income'),
  movement(2, 'Fondo indexado', 20000, 'investment'),
  movement(1, 'Cajero', 4000, 'expense'),
]
const ids = (found: Transaction[]) => found.map((transaction) => transaction.id)

test('with no filters every movement stays, in its order', () => {
  expect(isFiltering(NO_FILTERS)).toBe(false)
  expect(isFiltering({ ...NO_FILTERS, search: '  ' })).toBe(false)
  expect(ids(findMovements(all, NO_FILTERS))).toEqual([6, 5, 4, 3, 2, 1])
})

test('a search finds words whatever their accents, capitals and order', () => {
  expect(ids(findMovements(all, { ...NO_FILTERS, search: 'arbol SUPER' }))).toEqual([6])
  expect(ids(findMovements(all, { ...NO_FILTERS, search: 'nomina' }))).toEqual([3])
  expect(ids(findMovements(all, { ...NO_FILTERS, search: 'super nada' }))).toEqual([])
  expect(isFiltering({ ...NO_FILTERS, search: 'super' })).toBe(true)
})

test('a kind and a category narrow the list, together with the search', () => {
  expect(ids(findMovements(all, { ...NO_FILTERS, kind: 'expense' }))).toEqual([6, 5, 1])
  // A category has its expenses and its refunds, never an income.
  expect(ids(findMovements(all, { ...NO_FILTERS, category: 1 }))).toEqual([6, 4])
  expect(ids(findMovements(all, { ...NO_FILTERS, category: 'none' }))).toEqual([1])
  expect(ids(findMovements(all, { search: 'super', kind: 'refund', category: 1 }))).toEqual([4])
})

test('adds up each kind of money apart, a shared expense by its own share', () => {
  expect(movementsTotal(all)).toEqual({
    count: 6,
    spent_cents: 5000 + 3000 - 1000 + 4000,
    income_cents: 190000,
    moved_cents: 20000,
  })
})

test('says what a list adds up to, only with the kinds that are there', () => {
  expect(spaces(totalLine(all, 'EUR'))).toBe(
    '6 movimientos · 110,00 € gastados · 1.900,00 € ingresados · 200,00 € movidos',
  )
  expect(spaces(totalLine([all[0]!], 'EUR'))).toBe('1 movimiento · 50,00 € gastados')
  expect(spaces(totalLine([all[3]!], 'EUR'))).toBe('1 movimiento · 1.900,00 € ingresados')
  expect(spaces(totalLine([all[2]!], 'EUR'))).toBe('1 movimiento · 10,00 € devueltos')
  expect(totalLine([], 'EUR')).toBe('0 movimientos')
})

test('proposes the category of the latest expense with the same description', () => {
  const before = [
    movement(3, 'Supermercado', 100, 'expense', 2),
    movement(2, 'supermercado', 100, 'expense', 1),
    movement(1, 'Nómina', 100, 'income'),
  ]
  expect(lastCategory('  SUPERMERCADO ', before)).toBe(2)
  expect(lastCategory('Súpermercado', before)).toBe(2)
  // Part of a description is not the description; an income has no category to propose.
  expect(lastCategory('Super', before)).toBeNull()
  expect(lastCategory('Nómina', before)).toBeNull()
  expect(lastCategory('', before)).toBeNull()
})

test('offers each description once, newest first', () => {
  expect(
    knownDescriptions([
      { description: 'Café' },
      { description: 'Supermercado' },
      { description: 'cafe' },
    ]),
  ).toEqual(['Café', 'Supermercado'])
})
