import { expect, test } from 'vitest'

import { ingredientAmount, servingsLabel, stepServings } from './reading'

test('servings move one at a time', () => {
  expect(stepServings(2, 1)).toBe(3)
  expect(stepServings(2, -1)).toBe(1)
  expect(stepServings(2.5, -1)).toBe(1.5)
  expect(stepServings(1.5, 1)).toBe(2.5)
})

test('below one serving there is only a half, and it comes back to one', () => {
  expect(stepServings(1, -1)).toBe(0.5)
  expect(stepServings(1.5, -1)).toBe(1)
  expect(stepServings(0.5, -1)).toBe(0.5)
  expect(stepServings(0.5, 1)).toBe(1)
})

test('servings stop at the most the menu takes', () => {
  expect(stepServings(49.5, 1)).toBe(50)
  expect(stepServings(50, 1)).toBe(50)
})

test('says the servings in words', () => {
  expect(servingsLabel(1)).toBe('1 ración')
  expect(servingsLabel(2)).toBe('2 raciones')
  expect(servingsLabel(0.5)).toBe('0,5 raciones')
})

test('an ingredient comes to its quantity for one serving times the servings', () => {
  expect(ingredientAmount({ name: 'Lentejas', quantity: 90, unit: 'g' }, 3)).toBe('270 g')
  expect(ingredientAmount({ name: 'Huevo', quantity: 1, unit: '' }, 1.5)).toBe('1,5')
  expect(ingredientAmount({ name: 'Aceite', quantity: 0.1, unit: 'l' }, 3)).toBe('0,3 l')
})

test('an ingredient without a quantity is never given one', () => {
  expect(ingredientAmount({ name: 'Sal', quantity: null, unit: '' }, 4)).toBe('al gusto')
})
