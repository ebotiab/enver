import { describe, expect, it } from 'vitest'

import {
  bestLoad,
  exercisesOf,
  isBest,
  lastSessionLabel,
  lastTimeSets,
  loadPoints,
  plannedKg,
  plannedReps,
  setsSummary,
  startingExercises,
  startingSets,
  stepped,
  toSets,
} from './progress'

const press = {
  name: 'Press banca',
  sets: 3,
  reps: '8-10',
  load: '40 kg',
  rest_seconds: 90,
  notes: '',
}

describe('what a plan asks for', () => {
  it('reads the reps only when they are a count', () => {
    expect(plannedReps('10')).toBe(10)
    expect(plannedReps('8-10')).toBe(8)
    expect(plannedReps('10 por pierna')).toBe(10)
    expect(plannedReps('30 s')).toBeNull()
    expect(plannedReps('al fallo')).toBeNull()
    expect(plannedReps('')).toBeNull()
  })

  it('reads the load only when it is in kilos', () => {
    expect(plannedKg('40 kg')).toBe(40)
    expect(plannedKg('22,5')).toBe(22.5)
    expect(plannedKg('RPE 8')).toBeNull()
    expect(plannedKg('50% 1RM')).toBeNull()
    expect(plannedKg('banda roja')).toBeNull()
  })
})

describe('startingSets', () => {
  it('starts from the plan when there is no history', () => {
    expect(startingSets(press, null)).toEqual([
      { reps: '8', load: '40' },
      { reps: '8', load: '40' },
      { reps: '8', load: '40' },
    ])
  })

  it('suggests the load of the last session, never a higher one', () => {
    const last = {
      day: '2026-11-27',
      sets: [
        { reps: 10, load_kg: 37.5 },
        { reps: 9, load_kg: 35 },
      ],
    }
    // The plan says 40 kg; the last session moved less, and that is what is offered.
    const sets = startingSets(press, last)
    expect(sets).toEqual([
      { reps: '8', load: '37.5' },
      { reps: '8', load: '35' },
      { reps: '8', load: '35' },
    ])
    const heaviest = Math.max(...last.sets.map((set) => set.load_kg))
    expect(Math.max(...sets.map((set) => Number(set.load)))).toBeLessThanOrEqual(heaviest)
  })

  it('leaves the load empty when the last session had none', () => {
    const last = { day: '2026-11-27', sets: [{ reps: 12, load_kg: null }] }
    expect(startingSets({ ...press, sets: 1 }, last)).toEqual([{ reps: '8', load: '' }])
  })

  it('takes the reps and the count from the last session when the plan has none', () => {
    const plank = { name: 'Plancha', sets: null, reps: '', load: '', rest_seconds: null, notes: '' }
    const last = {
      day: '2026-11-27',
      sets: [
        { reps: 1, load_kg: null },
        { reps: 1, load_kg: null },
      ],
    }
    expect(startingSets(plank, last)).toEqual([
      { reps: '1', load: '' },
      { reps: '1', load: '' },
    ])
    expect(startingSets(plank, null)).toEqual([{ reps: '', load: '' }])
    // A hold of 30 seconds is not 30 reps.
    expect(startingSets({ ...plank, sets: 1, reps: '30 s' }, null)).toEqual([
      { reps: '', load: '' },
    ])
  })
})

describe('lastTimeSets', () => {
  const last = {
    day: '2026-11-27',
    sets: [
      { reps: 10, load_kg: 37.5 },
      { reps: 9, load_kg: 35 },
    ],
  }

  it('starts from the last session, set by set, reps and load alike', () => {
    expect(lastTimeSets(press, last, 3)).toEqual([
      { reps: '10', load: '37,5' },
      { reps: '9', load: '35' },
      { reps: '9', load: '35' },
    ])
  })

  it('never offers a load higher than the last session', () => {
    // The plan says 40 kg; the last session moved less.
    const heaviest = Math.max(...last.sets.map((set) => set.load_kg))
    for (const set of lastTimeSets(press, last, 5)) {
      expect(Number(set.load.replace(',', '.'))).toBeLessThanOrEqual(heaviest)
    }
  })

  it('takes the plan when there is no last session, and nothing when the plan has no number', () => {
    expect(lastTimeSets(press, null, 2)).toEqual([
      { reps: '8', load: '40' },
      { reps: '8', load: '40' },
    ])
    const plank = { ...press, name: 'Plancha', reps: '30 s', load: 'banda roja' }
    expect(lastTimeSets(plank, null, 1)).toEqual([{ reps: '', load: '' }])
  })

  it('leaves empty what the last session did not have', () => {
    const hold = { day: '2026-11-27', sets: [{ reps: null, load_kg: null }] }
    expect(lastTimeSets({ ...press, reps: '30 s' }, hold, 1)).toEqual([{ reps: '', load: '' }])
  })
})

describe('correcting a set', () => {
  it('moves by one tap, never below zero', () => {
    expect(stepped('10', 1)).toBe('11')
    expect(stepped('40', 2.5)).toBe('42,5')
    expect(stepped('42,5', -2.5)).toBe('40')
    expect(stepped('1', -2.5)).toBe('0')
    expect(stepped('', 2.5)).toBe('2,5')
    expect(stepped('', -1)).toBe('')
  })

  it('marks a load above every one in the history', () => {
    const best = bestLoad([
      { day: '2026-11-20', load_kg: 35 },
      { day: '2026-11-27', load_kg: 37.5 },
    ])
    expect(best).toBe(37.5)
    expect(isBest('40', best)).toBe(true)
    expect(isBest('37,5', best)).toBe(false)
    expect(isBest('', best)).toBe(false)
    // Without history there is nothing to beat.
    expect(isBest('40', bestLoad([]))).toBe(false)
  })
})

describe('startingExercises', () => {
  it('pairs each exercise with its own progress, by position', () => {
    const row = { ...press, name: 'Remo', sets: 1, reps: '12', load: '' }
    const progress = [
      { exercise: 'Press banca', last: null, history: [] },
      {
        exercise: 'Remo',
        last: { day: '2026-11-27', sets: [{ reps: 12, load_kg: 30 }] },
        history: [],
      },
    ]
    expect(startingExercises([press, row], progress)).toEqual([
      { exercise: 'Press banca', sets: startingSets(press, null) },
      { exercise: 'Remo', sets: [{ reps: '12', load: '30' }] },
    ])
  })
})

describe('the sets of a workout', () => {
  const sets = [
    { exercise: 'Press banca', reps: 10, load_kg: 40 },
    { exercise: 'Press banca', reps: 8, load_kg: 42.5 },
    { exercise: 'Plancha', reps: null, load_kg: null },
  ]

  it('groups them by exercise and back, unchanged', () => {
    const groups = exercisesOf(sets)
    expect(groups).toEqual([
      {
        exercise: 'Press banca',
        sets: [
          { reps: '10', load: '40' },
          { reps: '8', load: '42.5' },
        ],
      },
      { exercise: 'Plancha', sets: [{ reps: '', load: '' }] },
    ])
    expect(toSets(groups)).toEqual(sets)
  })

  it('takes a decimal comma', () => {
    expect(toSets([{ exercise: 'Remo', sets: [{ reps: ' 10 ', load: '22,5' }] }])).toEqual([
      { exercise: 'Remo', reps: 10, load_kg: 22.5 },
    ])
  })
})

describe('setsSummary', () => {
  it('counts repeated sets once', () => {
    const same = { reps: 10, load_kg: 40 }
    expect(setsSummary([same, same, same, same])).toBe('4 × 10 reps con 40 kg')
    expect(
      setsSummary([
        { reps: 10, load_kg: 42.5 },
        { reps: 8, load_kg: 40 },
        { reps: 8, load_kg: 40 },
      ]),
    ).toBe('10 reps con 42,5 kg, 2 × 8 reps con 40 kg')
  })

  it('says what there is when reps or load are missing', () => {
    expect(setsSummary([{ reps: 1, load_kg: null }])).toBe('1 rep')
    expect(setsSummary([{ reps: null, load_kg: 16 }])).toBe('16 kg')
    expect(
      setsSummary([
        { reps: null, load_kg: null },
        { reps: null, load_kg: null },
      ]),
    ).toBe('2 series')
  })

  it('names the day of the last session', () => {
    const last = { day: '2026-11-27', sets: [{ reps: 10, load_kg: 40 }] }
    expect(lastSessionLabel(last, '2026-11-30')).toBe('Última vez, 27 nov: 10 reps con 40 kg')
  })

  it('draws one point per session', () => {
    const history = [
      { day: '2026-11-20', load_kg: 37.5 },
      { day: '2026-11-27', load_kg: 40 },
    ]
    expect(loadPoints(history, '2026-11-30')).toEqual([
      { label: '20 nov', value: 37.5 },
      { label: '27 nov', value: 40 },
    ])
  })
})
