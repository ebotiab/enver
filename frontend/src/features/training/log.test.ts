import { describe, expect, it } from 'vitest'

import type { Workout } from '../../api/client'
import { byWeek, logRange, workoutDetail } from './log'

function workout(id: number, day: string, extra: Partial<Workout> = {}): Workout {
  return {
    id,
    routine_id: null,
    day,
    title: 'Entreno',
    status: 'done',
    minutes: 45,
    effort: null,
    pain: null,
    notes: '',
    ...extra,
  }
}

describe('the training log', () => {
  it('covers eight whole weeks, ending with the current one', () => {
    expect(logRange('2026-12-02')).toEqual({ start: '2026-10-12', end: '2026-12-06' })
  })

  it('groups the workouts by week, newest first as they come', () => {
    const sunday = workout(3, '2026-11-29')
    const monday = workout(2, '2026-11-23')
    const older = workout(1, '2026-11-20')
    expect(byWeek([sunday, monday, older])).toEqual([
      { monday: '2026-11-23', workouts: [sunday, monday] },
      { monday: '2026-11-16', workouts: [older] },
    ])
  })

  it('sums up a workout with effort and pain when they were noted', () => {
    expect(workoutDetail(workout(1, '2026-11-23', { effort: 7, pain: 0 }))).toBe(
      'lun 23 nov, Hecho, 45 min, esfuerzo 7, dolor 0',
    )
    expect(workoutDetail(workout(2, '2026-11-24', { status: 'skipped', minutes: null }))).toBe(
      'mar 24 nov, No hecho',
    )
  })

  it('says when a workout was done, where the person is, if it has its times', () => {
    const timed = workout(1, '2026-11-30', {
      started_at: '2026-11-30T17:05:00Z',
      ended_at: '2026-11-30T17:51:00Z',
      minutes: 46,
    })
    expect(workoutDetail(timed, 'Europe/Madrid')).toBe('lun 30 nov, 18:05 – 18:51, Hecho, 46 min')
  })
})
