import { describe, expect, it } from 'vitest'

import type { Ingredient, Meal } from '../../api/client'
import {
  followingMeals,
  runningTimers,
  stepIngredients,
  stepMinutes,
  stepParts,
  timerKey,
} from './cooking'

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

describe('stepIngredients', () => {
  const list = (...names: string[]): Ingredient[] =>
    names.map((name) => ({ name, quantity: 1, unit: '' }))
  const named = (step: string, ...names: string[]) =>
    stepIngredients(step, list(...names)).map((index) => names[index])

  it('finds the ingredients a step names, in the order of the recipe', () => {
    expect(
      named('Añade las lentejas, la patata y agua.', 'Lentejas', 'Zanahoria', 'Patata'),
    ).toEqual(['Lentejas', 'Patata'])
  })

  it('gives none for a step that names none', () => {
    expect(named('Cuece 35 minutos a fuego medio.', 'Lentejas', 'Sal')).toEqual([])
    expect(named('Servir', 'Lentejas')).toEqual([])
    expect(named('Remover', ...[])).toEqual([])
  })

  it('does not mind accents, capitals, or one and many', () => {
    expect(named('EXPRIME EL LIMON', 'Limón')).toEqual(['Limón'])
    expect(named('Corta los limones y los tomates', 'Limón', 'Tomate')).toEqual(['Limón', 'Tomate'])
    expect(named('Pela la zanahoria', 'Zanahorias')).toEqual(['Zanahorias'])
  })

  it('only takes whole words', () => {
    expect(named('Prepara la salsa', 'Sal')).toEqual([])
    expect(named('Cuando sale el vapor, apaga', 'Sal')).toEqual([])
    expect(named('Echa la sal.', 'Sal')).toEqual(['Sal'])
  })

  it('knows an ingredient by its first word, not by an adjective others share', () => {
    expect(named('Incorpora los garbanzos', 'Garbanzos cocidos')).toEqual(['Garbanzos cocidos'])
    expect(named('Pela los huevos cocidos', 'Garbanzos cocidos', 'Huevo')).toEqual(['Huevo'])
    expect(named('Tuesta el pan', 'Arroz integral', 'Pan integral')).toEqual(['Pan integral'])
  })

  it('knows an ingredient by what it is made of when nothing else is called that', () => {
    expect(named('Dora el pollo', 'Pechuga de pollo')).toEqual(['Pechuga de pollo'])
    expect(named('Pica el ajo', 'Dientes de ajo')).toEqual(['Dientes de ajo'])
    expect(named('Dora el pollo', 'Pollo', 'Caldo de pollo')).toEqual(['Pollo'])
    expect(named('Añade el caldo', 'Pollo', 'Caldo de pollo')).toEqual(['Caldo de pollo'])
  })

  it('takes only the one written whole when several share a word', () => {
    expect(named('Corta el pimiento rojo', 'Pimiento rojo', 'Pimiento verde')).toEqual([
      'Pimiento rojo',
    ])
    expect(named('Corta los pimientos', 'Pimiento rojo', 'Pimiento verde')).toEqual([
      'Pimiento rojo',
      'Pimiento verde',
    ])
    expect(named('Vierte el caldo de pollo', 'Pollo', 'Caldo de pollo')).toEqual(['Caldo de pollo'])
  })

  it('still finds the plain one when the step names it apart from the longer one', () => {
    expect(
      named('Añade el pollo y cubre con el caldo de pollo', 'Pollo', 'Caldo de pollo'),
    ).toEqual(['Pollo', 'Caldo de pollo'])
    expect(named('Sofríe el tomate y añade el tomate frito', 'Tomate', 'Tomate frito')).toEqual([
      'Tomate',
      'Tomate frito',
    ])
  })

  it('does not take what is made from something for the thing itself', () => {
    expect(named('Añade las verduras y rehoga', 'Caldo de verduras', 'Puerro')).toEqual([])
    expect(named('Ralla la piel del limón', 'Zumo de limón')).toEqual([])
    expect(named('Añade las olivas', 'Aceite de oliva')).toEqual([])
    expect(named('Escurre el atún', 'Latas de atún')).toEqual(['Latas de atún'])
    expect(named('Exprime el limón', 'Gajos de un limón')).toEqual(['Gajos de un limón'])
  })

  it('does not take the small words of a step, or its numbers, for a name', () => {
    expect(named('Coloca sobre la bandeja', 'Sobre de levadura')).toEqual([])
    expect(named('Añade la levadura', 'Sobre de levadura')).toEqual(['Sobre de levadura'])
    expect(named('Hasta que te quede fino', 'Té')).toEqual([])
    expect(named('Cuece 2 minutos y reposa 1 hora', '2 huevos', 'Zumo de 1 limón')).toEqual([])
    expect(named('Bate los huevos', '2 huevos')).toEqual(['2 huevos'])
  })

  it('lists an ingredient written twice in the recipe both times, and once per step', () => {
    expect(stepIngredients('Sal, y más sal', list('Sal', 'Sal'))).toEqual([0, 1])
  })

  it('ignores a name with nothing to go by', () => {
    expect(named('Mezcla la masa de la base', 'de la', '')).toEqual([])
  })
})

describe('runningTimers', () => {
  it('lists the timers started with their step, in the order of the steps', () => {
    expect(
      runningTimers({ [timerKey(2, 0)]: 500, [timerKey(0, 1)]: 900, [timerKey(0, 0)]: 100 }),
    ).toEqual([
      { key: '0-0', step: 0, endsAt: 100 },
      { key: '0-1', step: 0, endsAt: 900 },
      { key: '2-0', step: 2, endsAt: 500 },
    ])
    expect(runningTimers({})).toEqual([])
  })
})
