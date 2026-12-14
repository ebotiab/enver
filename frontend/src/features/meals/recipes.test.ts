import { describe, expect, it } from 'vitest'

import type { Recipe } from '../../api/client'
import {
  draftProblem,
  ingredientDraft,
  matchesSearch,
  mealTypesLabel,
  readIngredients,
  recipesForSlot,
  stepsOf,
} from './recipes'

function recipe(id: number, name: string, meal_types: Recipe['meal_types']): Recipe {
  return { id, name, emoji: '', meal_types, minutes: null, steps: '', notes: '', ingredients: [] }
}

describe('matchesSearch', () => {
  it('finds a part of the name, whatever the case and the accents', () => {
    expect(matchesSearch('Puré de calabaza', 'pure')).toBe(true)
    expect(matchesSearch('Puré de calabaza', 'CALA')).toBe(true)
    expect(matchesSearch('Puré de calabaza', 'lentejas')).toBe(false)
  })

  it('matches everything while the search is empty', () => {
    expect(matchesSearch('Tortilla', '  ')).toBe(true)
  })
})

describe('stepsOf', () => {
  it('takes one step per line and skips the blank ones', () => {
    expect(stepsOf('Cocer las lentejas\n\n  Sofreír la verdura \n')).toEqual([
      'Cocer las lentejas',
      'Sofreír la verdura',
    ])
    expect(stepsOf('')).toEqual([])
  })
})

describe('recipesForSlot', () => {
  it('separates the recipes meant for the slot from the rest, keeping their order', () => {
    const porridge = recipe(1, 'Avena', ['breakfast'])
    const lentils = recipe(2, 'Lentejas', ['lunch', 'dinner'])
    const anything = recipe(3, 'Tostada', undefined)
    expect(recipesForSlot([porridge, lentils, anything], 'dinner')).toEqual({
      suited: [lentils],
      others: [porridge, anything],
    })
  })
})

describe('mealTypesLabel', () => {
  it('lists the meals in the order of the day', () => {
    expect(mealTypesLabel(['dinner', 'lunch'])).toBe('Comida y cena')
    expect(mealTypesLabel(['snack', 'dinner', 'breakfast'])).toBe('Desayuno, merienda y cena')
    expect(mealTypesLabel([])).toBe('')
  })
})

describe('ingredient rows', () => {
  it('shows a stored ingredient with a decimal comma', () => {
    expect(ingredientDraft(7, { name: 'Aceite', quantity: 1.5, unit: 'cucharadas' })).toEqual({
      id: 7,
      name: 'Aceite',
      quantity: '1,5',
      unit: 'cucharadas',
    })
    expect(ingredientDraft(8)).toEqual({ id: 8, name: '', quantity: '', unit: '' })
  })

  it('reads the rows, with no quantity for "to taste"', () => {
    const rows = [
      { id: 1, name: ' Lentejas ', quantity: '90', unit: 'g' },
      { id: 2, name: 'Aceite', quantity: '1,5', unit: ' cucharadas ' },
      { id: 3, name: 'Sal', quantity: '', unit: '' },
    ]
    expect(readIngredients(rows)).toEqual([
      { name: 'Lentejas', quantity: 90, unit: 'g' },
      { name: 'Aceite', quantity: 1.5, unit: 'cucharadas' },
      { name: 'Sal', quantity: null, unit: '' },
    ])
  })

  it('skips the rows left empty', () => {
    expect(readIngredients([{ id: 1, name: '', quantity: ' ', unit: '' }])).toEqual([])
  })

  it('refuses a quantity that is not a number above zero', () => {
    expect(draftProblem({ id: 1, name: 'Arroz', quantity: 'un puñado', unit: '' })).toBe('quantity')
    expect(draftProblem({ id: 1, name: 'Arroz', quantity: '0', unit: 'g' })).toBe('quantity')
    expect(readIngredients([{ id: 1, name: 'Arroz', quantity: 'mucho', unit: '' }])).toBeNull()
  })

  it('refuses an amount without the name of its ingredient', () => {
    expect(draftProblem({ id: 1, name: '', quantity: '80', unit: 'g' })).toBe('name')
    expect(draftProblem({ id: 1, name: '', quantity: '', unit: 'g' })).toBe('name')
    expect(draftProblem({ id: 1, name: 'Arroz', quantity: '80', unit: 'g' })).toBeNull()
  })
})
