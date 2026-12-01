import { describe, expect, it } from 'vitest'

import { appliesOn, forRoutine, forWeek, periodLabel, routinesLabel } from './guidelines'

const knee = { starts_on: '2026-11-20', ends_on: '2026-12-18', routine_ids: [2, 3] }
const open = { starts_on: '2026-11-01', ends_on: null, routine_ids: [] }

describe('appliesOn', () => {
  it('covers its first and last days', () => {
    expect(appliesOn(knee, '2026-11-19')).toBe(false)
    expect(appliesOn(knee, '2026-11-20')).toBe(true)
    expect(appliesOn(knee, '2026-12-18')).toBe(true)
    expect(appliesOn(knee, '2026-12-19')).toBe(false)
  })

  it('has no end until further notice', () => {
    expect(appliesOn(open, '2030-01-01')).toBe(true)
  })
})

describe('forRoutine', () => {
  it('only gives the guidelines about that routine, on that day', () => {
    expect(forRoutine([knee, open], 2, '2026-11-30')).toEqual([knee])
    expect(forRoutine([knee, open], 1, '2026-11-30')).toEqual([])
    expect(forRoutine([knee, open], 2, '2026-12-25')).toEqual([])
    expect(forRoutine([knee, open], null, '2026-11-30')).toEqual([])
  })
})

describe('forWeek', () => {
  const ended = { starts_on: '2026-11-01', ends_on: '2026-11-30', routine_ids: [] }
  const next = { starts_on: '2026-12-08', ends_on: null, routine_ids: [] }

  it('in this week, shows what applies from today on', () => {
    // Today is Tuesday 1 December: the one that ended on Monday is history.
    expect(forWeek([knee, open, ended, next], '2026-11-30', '2026-12-01')).toEqual([knee, open])
  })

  it('in another week, shows what applies on some day of it', () => {
    expect(forWeek([knee, open, ended, next], '2026-12-07', '2026-12-01')).toEqual([
      knee,
      open,
      next,
    ])
    expect(forWeek([knee, open, ended, next], '2026-11-23', '2026-12-01')).toEqual([
      knee,
      open,
      ended,
    ])
  })
})

describe('labels', () => {
  it('says its period', () => {
    expect(periodLabel(knee, '2026-11-30')).toBe('Desde 20 nov hasta 18 dic')
    expect(periodLabel(open, '2026-11-30')).toBe('Desde 1 nov, hasta nuevo aviso')
  })

  it('names its routines', () => {
    const routines = [
      { id: 1, name: 'Fuerza' },
      { id: 2, name: 'Pierna' },
      { id: 3, name: 'Rodilla' },
    ]
    expect(routinesLabel(knee, routines)).toBe('Para Pierna y Rodilla')
    expect(routinesLabel({ routine_ids: [1, 2, 3] }, routines)).toBe(
      'Para Fuerza, Pierna y Rodilla',
    )
    expect(routinesLabel(open, routines)).toBe('Para todo el entrenamiento')
    expect(routinesLabel({ routine_ids: [], for_routines: true }, routines)).toBe(
      'Para una rutina eliminada',
    )
  })
})
