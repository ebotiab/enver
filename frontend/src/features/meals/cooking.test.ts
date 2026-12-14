import { describe, expect, it } from 'vitest'

import type { Meal } from '../../api/client'
import { followingMeals, stepMinutes, stepParts } from './cooking'

function meal(id: number, day: string, slot: Meal['slot'], fields: Partial<Meal> = {}): Meal {
  return {
    id,
    day,
    slot,
    recipe_id: 7,
    recipe_name: 'Lentejas',
    title: '',
    servings: 1,
    note: '',
    prepared: false,
    ...fields,
  }
}

describe('stepMinutes', () => {
  it('finds the minutes a step says, in order', () => {
    expect(stepMinutes('Cocer 10 minutos y reposar 5 min')).toEqual([10, 5])
    expect(stepMinutes('Hornear 1 minuto')).toEqual([1])
  })

  it('takes the longer end of a range', () => {
    expect(stepMinutes('Freír 10-15 minutos')).toEqual([15])
    expect(stepMinutes('Freír de 10 a 15 minutos')).toEqual([15])
  })

  it('offers nothing when the step gives no minutes', () => {
    expect(stepMinutes('Sofreír la verdura')).toEqual([])
    expect(stepMinutes('Añadir 2 minutas')).toEqual([])
    expect(stepMinutes('Cocer 0 minutos')).toEqual([])
  })
})

describe('followingMeals', () => {
  const current = meal(1, '2026-12-01', 'lunch')

  it('lists later unprepared meals of the same recipe, in order', () => {
    const meals = [
      meal(4, '2026-12-03', 'dinner'),
      current,
      meal(2, '2026-12-01', 'dinner'),
      meal(3, '2026-12-02', 'lunch', { prepared: true }),
      meal(5, '2026-12-02', 'dinner', { recipe_id: 8 }),
      meal(6, '2026-11-30', 'dinner'),
    ]
    expect(followingMeals(meals, current).map((candidate) => candidate.id)).toEqual([2, 4])
  })

  it('has none for a meal without recipe', () => {
    const free = meal(1, '2026-12-01', 'lunch', { recipe_id: null })
    expect(
      followingMeals([free, meal(2, '2026-12-02', 'lunch', { recipe_id: null })], free),
    ).toEqual([])
  })
})

describe('stepParts', () => {
  it('sets apart the minutes a step says', () => {
    expect(stepParts('Cocer 20 minutos a fuego lento')).toEqual([
      { text: 'Cocer ', minutes: false },
      { text: '20 minutos', minutes: true },
      { text: ' a fuego lento', minutes: false },
    ])
  })

  it('keeps a step without minutes whole', () => {
    expect(stepParts('Sofreír la verdura')).toEqual([
      { text: 'Sofreír la verdura', minutes: false },
    ])
  })

  it('is the step again when joined, and marks what a timer would count', () => {
    for (const step of ['Dorar 5 min y reposar 10-15 minutos', '10 min', 'Añadir 2 minutas', '']) {
      const parts = stepParts(step)
      expect(parts.map((part) => part.text).join('')).toBe(step)
      expect(parts.filter((part) => part.minutes)).toHaveLength(stepMinutes(step).length)
    }
  })

  it('does not mark minutes no timer would count', () => {
    expect(stepParts('Dejar 0 minutos')).toEqual([{ text: 'Dejar 0 minutos', minutes: false }])
  })
})
