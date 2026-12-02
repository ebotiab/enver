import { describe, expect, it } from 'vitest'

import type { PortionSuggestion } from '../../api/client'
import { kcalText, missingText, servingsText, suggestionSteps } from './portion'

const portion: PortionSuggestion = {
  portion_factor: 1,
  suggested: 1.3,
  missing: [],
  under_18: false,
  weight_kg: 70,
  weight_day: '2026-11-20',
  age: 30,
  resting_kcal: 1649,
  daily_kcal: 2556,
  reference_kcal: 2000,
}

describe('missingText', () => {
  it('lists what is missing as a sentence', () => {
    expect(missingText(['height'])).toBe('tu altura')
    expect(missingText(['weight', 'sex', 'activity_level'])).toBe(
      'un peso apuntado en Entreno, el sexo y tu nivel de actividad',
    )
  })
})

describe('suggestionSteps', () => {
  it('explains the suggestion with the person’s numbers', () => {
    const steps = suggestionSteps(portion)
    expect(steps).toHaveLength(3)
    expect(steps[0]).toContain('1.649 kcal')
    expect(steps[1]).toContain('2.556 kcal')
    expect(steps[2]).toContain('2.556 entre 2.000, redondeado: 1,3.')
  })

  it('says nothing without a suggestion', () => {
    expect(suggestionSteps({ ...portion, suggested: null, daily_kcal: null })).toEqual([])
  })
})

describe('servingsText and kcalText', () => {
  it('write numbers as they are read in Spanish', () => {
    expect(servingsText(1)).toBe('1 ración')
    expect(servingsText(1.2)).toBe('1,2 raciones')
    expect(kcalText(2556)).toBe('2.556')
  })
})
