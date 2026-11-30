import { describe, expect, it } from 'vitest'

import type { Measurement } from '../../api/client'
import { measurementDetail, targetDistance, weightChange, weights } from './body'

function measurement(day: string, weight: number | null, waist: number | null = null): Measurement {
  return { day, weight_kg: weight, waist_cm: waist, note: '' }
}

const REFERENCE = '2026-11-30'

describe('weight over time', () => {
  it('keeps only the measurements with a weight', () => {
    const series = weights([
      measurement('2026-10-05', 73.9),
      measurement('2026-10-19', null, 85),
      measurement('2026-11-30', 73.1),
    ])
    expect(series).toEqual([
      { day: '2026-10-05', kg: 73.9 },
      { day: '2026-11-30', kg: 73.1 },
    ])
  })

  it('says how much it changed since the first weight', () => {
    const first = { day: '2026-10-05', kg: 73.9 }
    expect(weightChange([first, { day: '2026-11-30', kg: 73.1 }], REFERENCE)).toBe(
      '0,8 kg menos que el 5 oct',
    )
    expect(weightChange([first, { day: '2026-11-30', kg: 75 }], REFERENCE)).toBe(
      '1,1 kg más que el 5 oct',
    )
    expect(weightChange([first, { day: '2026-11-30', kg: 73.93 }], REFERENCE)).toBe(
      'Igual que el 5 oct',
    )
    expect(weightChange([first], REFERENCE)).toBeNull()
    expect(weightChange([], REFERENCE)).toBeNull()
  })

  it('says how far the target is, whichever side it is on', () => {
    expect(targetDistance(73.1, 68)).toBe('A 5,1 kg de tu objetivo de 68 kg')
    expect(targetDistance(66.5, 68)).toBe('A 1,5 kg de tu objetivo de 68 kg')
    expect(targetDistance(68.02, 68)).toBe('En tu objetivo de 68 kg')
  })

  it('sums up a measurement with what it has', () => {
    expect(measurementDetail(measurement('2026-11-30', 73.1, 84))).toBe('73,1 kg, cintura 84 cm')
    expect(measurementDetail(measurement('2026-11-30', null, 84.5))).toBe('cintura 84,5 cm')
  })
})
