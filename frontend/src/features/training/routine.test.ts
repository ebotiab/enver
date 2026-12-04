import { describe, expect, it } from 'vitest'

import type { Exercise } from '../../api/client'
import {
  emptyDraft,
  exerciseDetail,
  exerciseFigures,
  fromDraft,
  moved,
  nextPosition,
  toDraft,
  weekdaysLabel,
} from './routine'

const squat: Exercise = {
  name: 'Sentadilla',
  sets: 4,
  reps: '8-10',
  load: '40 kg',
  rest_seconds: 90,
  notes: 'Sin dolor',
}

describe('how a routine reads', () => {
  it('names its weekdays in calendar order', () => {
    expect(weekdaysLabel([5, 1, 3])).toBe('L, X, V')
    expect(weekdaysLabel([2])).toBe('M')
    expect(weekdaysLabel([])).toBe('Sin días fijos')
    expect(weekdaysLabel(undefined)).toBe('Sin días fijos')
    expect(weekdaysLabel([1, 2, 3, 4, 5, 6, 7])).toBe('Todos los días')
  })

  it('sums up an exercise with what it has', () => {
    expect(exerciseDetail(squat)).toBe('4 × 8-10, 40 kg, descanso 90 s')
    expect(exerciseDetail({ ...squat, reps: '', load: '', rest_seconds: null })).toBe('4 series')
    expect(exerciseDetail({ ...squat, sets: null, load: '', rest_seconds: 0 })).toBe('8-10')
    expect(exerciseDetail({ name: 'Plancha', reps: '', load: '', notes: '' })).toBe('')
  })
})

describe('editing the exercises of a routine', () => {
  it('goes to the form and back without changing', () => {
    expect(fromDraft(toDraft(squat, 1))).toEqual({ ...squat, catalog_id: null })
  })

  it('keeps the link to the exercise catalog when the routine is edited', () => {
    const linked = { ...squat, catalog_id: 'Barbell_Squat' }
    expect(fromDraft(toDraft(linked, 1))).toEqual(linked)
    expect(fromDraft({ ...toDraft(linked, 1), name: 'Sentadilla trasera' })).toEqual({
      ...linked,
      name: 'Sentadilla trasera',
    })
  })

  it('sends empty numbers as none and trims the text', () => {
    expect(fromDraft({ ...emptyDraft(2), name: ' Plancha ', reps: ' 30 s ' })).toEqual({
      name: 'Plancha',
      sets: null,
      reps: '30 s',
      load: '',
      rest_seconds: null,
      notes: '',
      catalog_id: null,
    })
  })

  it('moves an exercise up or down and stays put at the ends', () => {
    expect(moved(['a', 'b', 'c'], 2, -1)).toEqual(['a', 'c', 'b'])
    expect(moved(['a', 'b', 'c'], 0, 1)).toEqual(['b', 'a', 'c'])
    expect(moved(['a', 'b', 'c'], 0, -1)).toEqual(['a', 'b', 'c'])
    expect(moved(['a', 'b', 'c'], 2, 1)).toEqual(['a', 'b', 'c'])
  })

  it('puts a new routine after the existing ones', () => {
    expect(nextPosition([])).toBe(0)
    expect(nextPosition([{ position: 0 }, { position: 5 }])).toBe(6)
  })
})

describe('the figures of an exercise', () => {
  it('shows sets and reps, the load and the rest, each on its own', () => {
    expect(exerciseFigures(squat)).toEqual([
      { kind: 'sets', text: '4 × 8-10' },
      { kind: 'load', text: '40 kg' },
      { kind: 'rest', text: '90 s' },
    ])
  })

  it('leaves out what is not planned and counts sets alone', () => {
    const bare = { ...squat, reps: '', load: ' ', rest_seconds: null }
    expect(exerciseFigures({ ...bare, sets: 1 })).toEqual([{ kind: 'sets', text: '1 serie' }])
    expect(exerciseFigures({ ...bare, sets: 3 })).toEqual([{ kind: 'sets', text: '3 series' }])
    expect(exerciseFigures({ ...bare, sets: null, reps: '30 s' })).toEqual([
      { kind: 'sets', text: '30 s' },
    ])
    expect(exerciseFigures({ ...bare, sets: null })).toEqual([])
  })
})
