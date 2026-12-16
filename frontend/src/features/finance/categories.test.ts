import { expect, test } from 'vitest'

import { categoryColour, categoryEmoji } from './categories'

test('a category is drawn from its name, whatever its accents and capitals', () => {
  expect(categoryEmoji('Alimentación')).toBe('🛒')
  expect(categoryEmoji('SUSCRIPCIONES')).toBe('📺')
  expect(categoryEmoji('Gastos de vivienda')).toBe('🏠')
})

test('shopping is not the supermarket, and petrol is not a car', () => {
  expect(categoryEmoji('Compras')).toBe('🛍️')
  expect(categoryEmoji('Compra semanal')).toBe('🛒')
  expect(categoryEmoji('Gasolina')).toBe('⛽')
})

test('a short word does not draw a longer one that only starts like it', () => {
  expect(categoryEmoji('Movilidad')).toBe('🚌')
  expect(categoryEmoji('Móvil')).toBe('📱')
  expect(categoryEmoji('Barbería')).toBe('💇')
  expect(categoryEmoji('Bares')).toBe('🍽️')
})

test('a name that suggests nothing gets no emoji', () => {
  expect(categoryEmoji('Zzz')).toBe('')
  expect(categoryEmoji('')).toBe('')
})

test('a category keeps its colour when others are added or reordered', () => {
  const categories = [{ id: 7 }, { id: 3 }, { id: 12 }]
  expect(categoryColour(3, categories)).toBe('var(--cat-1)')
  expect(categoryColour(7, categories)).toBe('var(--cat-2)')
  expect(categoryColour(12, [...categories, { id: 20 }])).toBe('var(--cat-3)')
})

test('colours repeat past the eighth, and no category is the faint ink', () => {
  const categories = Array.from({ length: 10 }, (_, index) => ({ id: index + 1 }))
  expect(categoryColour(9, categories)).toBe('var(--cat-1)')
  expect(categoryColour(null, categories)).toBe('var(--ink-faint)')
})
