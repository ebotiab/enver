import { describe, expect, it } from 'vitest'

import { dayMark, dayMarkLabel, historyWeeks, streakLabel, ticksByHabit } from './habits'

const TODAY = '2026-12-02' // a Wednesday
const MON_WED_FRI = { weekdays: [1, 3, 5], since: '2026-11-01' }

describe('historyWeeks', () => {
  it('ends with the week of today and starts on a Monday', () => {
    const weeks = historyWeeks(TODAY, 3)
    expect(weeks).toHaveLength(3)
    expect(weeks[0]?.[0]).toBe('2026-11-16')
    expect(weeks[2]).toEqual([
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
    ])
  })
})

describe('dayMark', () => {
  it('tells done, missed, not due, pending today and the future apart', () => {
    expect(dayMark(MON_WED_FRI, '2026-11-30', TODAY, true)).toBe('done')
    expect(dayMark(MON_WED_FRI, '2026-11-27', TODAY, false)).toBe('missed')
    expect(dayMark(MON_WED_FRI, '2026-12-01', TODAY, false)).toBe('off')
    expect(dayMark(MON_WED_FRI, TODAY, TODAY, false)).toBe('today')
    expect(dayMark(MON_WED_FRI, '2026-12-04', TODAY, false)).toBe('future')
  })

  it('counts a tick on a day that is not due, and nothing before the habit started', () => {
    expect(dayMark(MON_WED_FRI, '2026-12-01', TODAY, true)).toBe('done')
    expect(dayMark(MON_WED_FRI, '2026-10-30', TODAY, false)).toBe('none')
  })
})

it('reads a day of the history out loud', () => {
  expect(dayMarkLabel('2026-11-30', 'done')).toBe('Lunes, 30 de noviembre: hecho')
})

it('groups the ticks by habit', () => {
  const ticks = ticksByHabit([
    { habit_id: 1, day: '2026-11-30' },
    { habit_id: 2, day: '2026-11-30' },
    { habit_id: 1, day: '2026-12-01' },
  ])
  expect([...(ticks.get(1) ?? [])]).toEqual(['2026-11-30', '2026-12-01'])
  expect(ticks.get(3)).toBeUndefined()
})

describe('streakLabel', () => {
  it('says the current streak and the best when it is longer', () => {
    expect(streakLabel({ current_streak: 0, best_streak: 0 })).toBe('Sin racha todavía')
    expect(streakLabel({ current_streak: 1, best_streak: 1 })).toBe('Racha de 1 día')
    expect(streakLabel({ current_streak: 3, best_streak: 12 })).toBe(
      'Racha de 3 días · mejor 12 días',
    )
    expect(streakLabel({ current_streak: 0, best_streak: 4 })).toBe('Sin racha · mejor 4 días')
  })
})
