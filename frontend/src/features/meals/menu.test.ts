import { describe, expect, it } from 'vitest'

import { daySummary, daysToPlan, foldedDays, mealDetails, weekOfParam } from './menu'

describe('weekOfParam', () => {
  const today = '2026-12-02'

  it('is the current week without a parameter', () => {
    expect(weekOfParam(null, today)).toBe('2026-11-30')
  })

  it('is the week the parameter names', () => {
    expect(weekOfParam('2026-12-07', today)).toBe('2026-12-07')
  })

  it('goes back to the Monday when the parameter is another day of the week', () => {
    expect(weekOfParam('2026-12-10', today)).toBe('2026-12-07')
  })

  it('ignores what is not a day', () => {
    expect(weekOfParam('pronto', today)).toBe('2026-11-30')
    expect(weekOfParam('2026-02-31', today)).toBe('2026-11-30')
  })
})

describe('mealDetails', () => {
  it('says nothing about one serving still to cook', () => {
    expect(mealDetails({ servings: 1, prepared: false })).toBe('')
  })

  it('gives the servings when they are not one', () => {
    expect(mealDetails({ servings: 2, prepared: false })).toBe('2 raciones')
    expect(mealDetails({ servings: 1.5, prepared: false })).toBe('1,5 raciones')
  })

  it('says when the meal is already prepared', () => {
    expect(mealDetails({ servings: 1, prepared: true })).toBe('Ya preparado')
    expect(mealDetails({ servings: 3, prepared: true })).toBe('3 raciones, ya preparado')
  })
})

describe('daysToPlan', () => {
  it('leaves out the days of the week that have passed', () => {
    expect(daysToPlan('2026-11-30', '2026-12-04')).toEqual([
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
    ])
  })

  it('is the whole of a week to come', () => {
    expect(daysToPlan('2026-12-07', '2026-12-04')).toHaveLength(7)
  })

  it('is nothing for a week that is over', () => {
    expect(daysToPlan('2026-11-23', '2026-12-04')).toEqual([])
  })
})

describe('foldedDays', () => {
  it('folds the days already gone of the week today is in', () => {
    expect(foldedDays('2026-11-30', '2026-12-02')).toEqual(['2026-11-30', '2026-12-01'])
  })

  it('folds nothing on a Monday', () => {
    expect(foldedDays('2026-11-30', '2026-11-30')).toEqual([])
  })

  it('folds nothing of another week, gone or to come', () => {
    expect(foldedDays('2026-11-23', '2026-12-02')).toEqual([])
    expect(foldedDays('2026-12-07', '2026-12-02')).toEqual([])
  })
})

describe('daySummary', () => {
  it('counts the meals of a day', () => {
    expect(daySummary(0)).toBe('Nada planificado')
    expect(daySummary(1)).toBe('1 comida')
    expect(daySummary(3)).toBe('3 comidas')
  })
})
