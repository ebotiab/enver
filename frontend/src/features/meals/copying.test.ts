import { describe, expect, it } from 'vitest'

import type { Meal } from '../../api/client'
import {
  clashingDays,
  copiedCount,
  copiedMessage,
  countByWeekday,
  daysPhrase,
  placed,
} from './copying'

function meal(day: string, slot: Meal['slot']): Meal {
  const fields = { recipe_id: null, recipe_name: null, title: 'Algo', servings: 1, note: '' }
  return { id: 1, day, slot, prepared: false, ...fields }
}

describe('placed', () => {
  it('places each meal on its day of the week, Monday first', () => {
    const week = placed([meal('2026-11-30', 'lunch'), meal('2026-12-06', 'dinner')])
    expect(week.map((m) => [m.weekday, m.slot])).toEqual([
      [0, 'lunch'],
      [6, 'dinner'],
    ])
  })
})

describe('countByWeekday', () => {
  it('counts the meals of each day', () => {
    const source = [
      { weekday: 0, slot: 'lunch' as const },
      { weekday: 0, slot: 'dinner' as const },
      { weekday: 3, slot: 'lunch' as const },
    ]
    expect(countByWeekday(source)).toEqual([2, 0, 0, 1, 0, 0, 0])
  })
})

describe('clashingDays', () => {
  const source = [
    { weekday: 0, slot: 'lunch' as const },
    { weekday: 2, slot: 'dinner' as const },
    { weekday: 4, slot: 'lunch' as const },
  ]

  it('finds the chosen days where a planned meal would be replaced', () => {
    const target = [
      { weekday: 4, slot: 'lunch' as const },
      { weekday: 0, slot: 'lunch' as const },
    ]
    expect(clashingDays(source, target, [0, 1, 2, 3, 4])).toEqual([0, 4])
  })

  it('ignores meals in slots the origin leaves empty, and days not chosen', () => {
    const target = [
      { weekday: 2, slot: 'lunch' as const },
      { weekday: 4, slot: 'lunch' as const },
    ]
    expect(clashingDays(source, target, [0, 2])).toEqual([])
  })
})

describe('copiedCount', () => {
  it('counts the meals of the chosen days', () => {
    const source = [
      { weekday: 0, slot: 'lunch' as const },
      { weekday: 0, slot: 'dinner' as const },
      { weekday: 5, slot: 'lunch' as const },
    ]
    expect(copiedCount(source, [0, 1])).toBe(2)
    expect(copiedCount(source, [])).toBe(0)
  })
})

describe('daysPhrase', () => {
  it('names the days as they go inside a sentence', () => {
    expect(daysPhrase([0])).toBe('el lunes')
    expect(daysPhrase([0, 2, 6])).toBe('el lunes, el miércoles y el domingo')
  })
})

describe('copiedMessage', () => {
  it('says how many meals were copied', () => {
    expect(copiedMessage(1)).toBe('1 comida copiada.')
    expect(copiedMessage(4)).toBe('4 comidas copiadas.')
  })
})
