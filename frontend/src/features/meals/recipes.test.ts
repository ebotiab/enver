import { describe, expect, it } from 'vitest'

import type { Recipe } from '../../api/client'
import {
  draftProblem,
  findRecipes,
  ingredientDraft,
  isFiltering,
  matchesSearch,
  mealTypesLabel,
  NO_FILTERS,
  readIngredients,
  recipeFacts,
  recipesToPlan,
  searchHit,
  stepsOf,
  type RecipeFilters,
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

describe('recipesToPlan', () => {
  const porridge = recipe(1, 'Avena', ['breakfast'])
  const lentils = {
    ...recipe(2, 'Lentejas', ['lunch', 'dinner']),
    ingredients: [{ name: 'Zanahoria', quantity: 1, unit: '' }],
  }
  const anything = recipe(3, 'Tostada', undefined)
  const hit = (found: Recipe, ingredient: string | null = null) => ({ recipe: found, ingredient })

  it('separates the recipes meant for the slot from the rest, keeping their order', () => {
    expect(recipesToPlan([porridge, lentils, anything], 'dinner', '')).toEqual({
      suited: [hit(lentils)],
      others: [hit(porridge), hit(anything)],
    })
  })

  it('keeps only what answers the search, by name or by ingredient', () => {
    expect(recipesToPlan([porridge, lentils, anything], 'dinner', 'zana')).toEqual({
      suited: [hit(lentils, 'Zanahoria')],
      others: [],
    })
    expect(recipesToPlan([porridge, lentils, anything], 'dinner', 'tos')).toEqual({
      suited: [],
      others: [hit(anything)],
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

const dish = (over: Partial<Recipe>): Recipe => ({
  id: 1,
  name: 'Lentejas con verduras',
  emoji: '',
  meal_types: ['lunch', 'dinner'],
  minutes: 40,
  steps: '',
  notes: '',
  ingredients: [],
  stretch: [],
  ...over,
})

describe('searchHit', () => {
  const stew = dish({
    ingredients: [
      { name: 'Lentejas', quantity: 90, unit: 'g' },
      { name: 'Calabacín', quantity: 1, unit: '' },
    ],
  })

  it('finds a recipe by its name, whatever the accents and the case', () => {
    expect(searchHit(stew, 'LENTEJAS')).toBe('name')
    expect(searchHit(dish({ name: 'Puré de calabaza' }), 'pure')).toBe('name')
  })

  it('finds it by an ingredient, and says which', () => {
    expect(searchHit(stew, 'calabacin')).toEqual({ ingredient: 'Calabacín' })
  })

  it('prefers the name when both answer', () => {
    expect(searchHit(stew, 'lentej')).toBe('name')
  })

  it('finds nothing in what the recipe does not have', () => {
    expect(searchHit(stew, 'arroz')).toBeNull()
    // What stretches it is not what it is made of.
    expect(
      searchHit(dish({ stretch: [{ name: 'Arroz', quantity: 40, unit: 'g' }] }), 'arroz'),
    ).toBeNull()
  })

  it('takes an empty search as no search', () => {
    expect(searchHit(stew, '  ')).toBe('name')
  })
})

describe('findRecipes', () => {
  const porridge = dish({ id: 1, name: 'Gachas', meal_types: ['breakfast'], minutes: 10 })
  const stew = dish({
    id: 2,
    minutes: 40,
    ingredients: [{ name: 'Zanahoria', quantity: 1, unit: '' }],
  })
  const salad = dish({ id: 3, name: 'Ensalada', meal_types: ['dinner'], minutes: 20 })
  const untimed = dish({ id: 4, name: 'Plato sorpresa', meal_types: [], minutes: null })
  const all = [porridge, stew, salad, untimed]
  const names = (filters: Partial<RecipeFilters>) =>
    findRecipes(all, { ...NO_FILTERS, ...filters }).map((found) => found.recipe.name)

  it('shows every recipe without filters, in the order given', () => {
    expect(names({})).toEqual(['Gachas', 'Lentejas con verduras', 'Ensalada', 'Plato sorpresa'])
  })

  it('keeps the recipes meant for a meal of the day', () => {
    expect(names({ type: 'dinner' })).toEqual(['Lentejas con verduras', 'Ensalada'])
    expect(names({ type: 'snack' })).toEqual([])
  })

  it('keeps the quick ones: up to 20 minutes, and only when the recipe says its minutes', () => {
    expect(names({ quick: true })).toEqual(['Gachas', 'Ensalada'])
  })

  it('applies the search and the filters together', () => {
    expect(names({ type: 'dinner', quick: true })).toEqual(['Ensalada'])
    expect(names({ search: 'ensa', type: 'breakfast' })).toEqual([])
  })

  it('says which ingredient a recipe was found by', () => {
    expect(findRecipes(all, { ...NO_FILTERS, search: 'zanahoria' })).toEqual([
      { recipe: stew, ingredient: 'Zanahoria' },
    ])
    expect(findRecipes(all, { ...NO_FILTERS, search: 'gachas' })).toEqual([
      { recipe: porridge, ingredient: null },
    ])
  })
})

describe('isFiltering', () => {
  it('is false until something is asked for', () => {
    expect(isFiltering(NO_FILTERS)).toBe(false)
    expect(isFiltering({ ...NO_FILTERS, search: ' ' })).toBe(false)
    expect(isFiltering({ ...NO_FILTERS, search: 'a' })).toBe(true)
    expect(isFiltering({ ...NO_FILTERS, type: 'lunch' })).toBe(true)
    expect(isFiltering({ ...NO_FILTERS, quick: true })).toBe(true)
  })
})

describe('recipeFacts', () => {
  it('counts the ingredients and the steps', () => {
    expect(
      recipeFacts(
        dish({
          ingredients: [
            { name: 'Lentejas', quantity: 90, unit: 'g' },
            { name: 'Sal', quantity: null, unit: '' },
          ],
          steps: 'Cocer\n\nServir\n',
        }),
      ),
    ).toBe('2 ingredientes · 2 pasos')
  })

  it('uses the singular for one', () => {
    expect(
      recipeFacts(
        dish({ ingredients: [{ name: 'Avena', quantity: 50, unit: 'g' }], steps: 'Cocer' }),
      ),
    ).toBe('1 ingrediente · 1 paso')
  })

  it('says what a recipe lacks', () => {
    expect(recipeFacts(dish({}))).toBe('Sin ingredientes · sin pasos')
    expect(recipeFacts(dish({ ingredients: [{ name: 'Avena', quantity: 50, unit: 'g' }] }))).toBe(
      '1 ingrediente · sin pasos',
    )
  })
})
