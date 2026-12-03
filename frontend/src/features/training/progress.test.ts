import { describe, expect, it } from 'vitest'

import {
  bestLoad,
  bestMark,
  cleanKg,
  cleanReps,
  exercisesOf,
  isBest,
  lastSessionLabel,
  lastSessionShort,
  lastTimeSets,
  loadPoints,
  plannedKg,
  plannedReps,
  setLabel,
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
    expect(stepped('', 2.5)).toBe('2,5')
    expect(stepped('', -1)).toBe('')
  })

  it('empties a field brought down to zero: empty is saved as nothing, not zero', () => {
    expect(stepped(stepped('', 1), -1)).toBe('')
    expect(stepped(stepped('', 2.5), -2.5)).toBe('')
    expect(stepped('1', -2.5)).toBe('')
  })

  it('never lets a field hold something that is not a number', () => {
    expect(cleanKg('1,2,3')).toBe('1,23')
    expect(cleanKg('42.5')).toBe('42.5')
    expect(cleanKg('42,567')).toBe('42,56')
    expect(cleanKg('abc')).toBe('')
    expect(cleanKg(',5')).toBe('0,5')
    expect(cleanKg('123456')).toBe('1234')
    expect(cleanReps('8,5')).toBe('85')
    expect(cleanReps('123456')).toBe('1234')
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

describe('lastSessionShort', () => {
  it('says the day and the heaviest load, in a few words', () => {
    const last = {
      day: '2026-11-27',
      sets: [
        { reps: 10, load_kg: 37.5 },
        { reps: 9, load_kg: 40 },
      ],
    }
    expect(lastSessionShort(last, '2026-11-30')).toBe('27 nov · 40 kg')
    expect(lastSessionShort({ ...last, sets: [{ reps: 10, load_kg: null }] }, '2026-11-30')).toBe(
      '27 nov',
    )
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

describe('bestMark', () => {
  it('is the heaviest load and the first day it was lifted', () => {
    expect(
      bestMark([
        { day: '2026-11-20', load_kg: 35 },
        { day: '2026-11-23', load_kg: 40 },
        { day: '2026-11-27', load_kg: 40 },
        { day: '2026-11-30', load_kg: 37.5 },
      ]),
    ).toEqual({ load_kg: 40, day: '2026-11-23' })
    expect(bestMark([])).toBeNull()
  })
})

describe('setLabel', () => {
  it('says a set in as few words as it can', () => {
    expect(setLabel({ reps: 10, load_kg: 37.5 })).toBe('10 × 37,5 kg')
    expect(setLabel({ reps: 12, load_kg: null })).toBe('12 reps')
    expect(setLabel({ reps: 1, load_kg: null })).toBe('1 rep')
    expect(setLabel({ reps: null, load_kg: 20 })).toBe('20 kg')
    expect(setLabel({ reps: null, load_kg: null })).toBe('')
  })
})
