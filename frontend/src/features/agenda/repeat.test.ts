import { describe, expect, it } from 'vitest'

import { repeatLabel, repeatNote } from './repeat'

describe('repeating tasks', () => {
  it('names how often a task repeats', () => {
    expect(repeatLabel('weekly')).toBe('Cada semana')
    expect(repeatLabel('monthly')).toBe('Cada mes')
    expect(repeatLabel('yearly')).toBe('Cada año')
    expect(repeatLabel(null)).toBe('')
  })

  it('warns when the day does not fit every month or year', () => {
    expect(repeatNote('monthly', '2027-01-31')).toBe('Los meses sin día 31, cae en su último día.')
    expect(repeatNote('monthly', '2027-01-29')).toBe('Los meses sin día 29, cae en su último día.')
    expect(repeatNote('monthly', '2027-01-28')).toBe('')
    expect(repeatNote('yearly', '2028-02-29')).toBe('Los años sin 29 de febrero, cae el 28.')
    expect(repeatNote('yearly', '2027-01-31')).toBe('')
    expect(repeatNote('weekly', '2027-01-31')).toBe('')
    expect(repeatNote('', '2027-01-31')).toBe('')
  })
})
