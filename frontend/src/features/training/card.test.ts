import { describe, expect, it } from 'vitest'

import { hasCard } from './card'

const squat = { name: 'Sentadilla', sets: 3, reps: '8', load: '', rest_seconds: 60, notes: '' }
const linked = {
  id: 'Barbell_Squat',
  name: 'Sentadilla con barra',
  name_en: 'Barbell Squat',
  primary_muscles: ['cuádriceps' as const],
  secondary_muscles: [],
  equipment: 'barra' as const,
  level: 'principiante' as const,
  category: 'fuerza' as const,
  images: [],
  steps: [],
  common_rank: null,
}

describe('hasCard', () => {
  it('has a card with the catalog, a note or a history', () => {
    expect(hasCard(squat, linked, undefined)).toBe(true)
    expect(hasCard({ ...squat, notes: 'Rodillas fuera' }, undefined, undefined)).toBe(true)
    const history = {
      exercise: 'Sentadilla',
      last: null,
      history: [{ day: '2026-11-20', load_kg: 60 }],
    }
    expect(hasCard(squat, undefined, history)).toBe(true)
  })

  it('has none with nothing to show, a note of blanks included', () => {
    expect(hasCard({ ...squat, notes: '  ' }, undefined, undefined)).toBe(false)
    expect(hasCard(squat, undefined, { exercise: 'Sentadilla', last: null, history: [] })).toBe(
      false,
    )
  })
})
