import { describe, expect, it } from 'vitest'

import type { Workout } from '../../api/client'
import {
  byWeek,
  logRange,
  setGroups,
  weekBars,
  weekTitle,
  workoutDuration,
  workoutFacts,
} from './log'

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

  it('gives the facts of a workout, with effort and pain when they were noted', () => {
    expect(workoutFacts(workout(1, '2026-11-23', { effort: 7, pain: 0 }))).toEqual([
      {
        key: 'duration',
        label: 'Duración',
        value: '45 min',
        short: '45 min',
        spoken: 'duración 45 min',
      },
      { key: 'effort', label: 'Esfuerzo', value: '7', short: '7', spoken: 'esfuerzo 7 de 10' },
      { key: 'pain', label: 'Dolor', value: '0', short: '0', spoken: 'dolor 0 de 10' },
    ])
    expect(workoutFacts(workout(2, '2026-11-24', { status: 'skipped', minutes: null }))).toEqual([])
  })

  it('says when a workout was done, where the person is, if it has its times', () => {
    const timed = workout(1, '2026-11-30', {
      started_at: '2026-11-30T17:05:00Z',
      ended_at: '2026-11-30T17:51:00Z',
      minutes: 46,
    })
    expect(workoutFacts(timed, 'Europe/Madrid')).toEqual([
      {
        key: 'duration',
        label: 'Duración',
        value: '46 min',
        short: '46 min',
        spoken: 'duración 46 min',
      },
      {
        key: 'time',
        label: 'Horario',
        value: '18:05 – 18:51',
        short: '18:05 – 18:51',
        spoken: 'horario 18:05 – 18:51',
      },
    ])
  })

  it('counts the sets and the kilos moved, when there are sets', () => {
    const sets = [
      { exercise: 'Press', reps: 10, load_kg: 40 },
      { exercise: 'Press', reps: 8, load_kg: 22.5 },
      { exercise: 'Plancha', reps: null, load_kg: null },
    ]
    expect(workoutFacts(workout(1, '2026-11-23', { minutes: 125, sets }))).toEqual([
      {
        key: 'duration',
        label: 'Duración',
        value: '2 h 5 min',
        short: '2 h 5 min',
        spoken: 'duración 2 h 5 min',
      },
      // The figure says «3» over «Series»; the card «3 series», and nothing says it twice.
      { key: 'sets', label: 'Series', value: '3', short: '3 series', spoken: '3 series' },
      {
        key: 'kilos',
        label: 'Kilos movidos',
        value: '580 kg',
        short: '580 kg',
        spoken: '580 kg movidos',
      },
    ])
    const one = [{ exercise: 'Plancha', reps: null, load_kg: null }]
    expect(workoutFacts(workout(2, '2026-11-23', { minutes: null, sets: one }))).toEqual([
      { key: 'sets', label: 'Series', value: '1', short: '1 serie', spoken: '1 serie' },
    ])
  })

  it('says «<1 min» for a guided workout of less than a minute, as its summary does', () => {
    const quick = workout(1, '2026-11-30', {
      started_at: '2026-11-30T17:05:00Z',
      ended_at: '2026-11-30T17:05:40Z',
      minutes: 1,
    })
    expect(workoutDuration(quick)).toBe('<1 min')
    expect(workoutDuration(workout(2, '2026-11-30', { minutes: 1 }))).toBe('1 min')
    expect(workoutDuration(workout(3, '2026-11-30', { minutes: null }))).toBeNull()
  })

  it('counts the sessions of each of the eight weeks, oldest first, gaps included', () => {
    const bars = weekBars(
      [
        workout(4, '2026-12-01'),
        workout(3, '2026-11-30'),
        workout(5, '2026-11-25', { status: 'skipped' }),
        workout(2, '2026-11-24', { status: 'adapted' }),
        workout(1, '2026-10-12'),
      ],
      '2026-12-02',
    )
    expect(bars.map((bar) => [bar.monday, bar.sessions])).toEqual([
      ['2026-10-12', 1],
      ['2026-10-19', 0],
      ['2026-10-26', 0],
      ['2026-11-02', 0],
      ['2026-11-09', 0],
      ['2026-11-16', 0],
      ['2026-11-23', 1],
      ['2026-11-30', 2],
    ])
  })

  it('names the current week and the others by their days', () => {
    expect(weekTitle('2026-11-30', '2026-12-02')).toBe('Esta semana')
    expect(weekTitle('2026-11-23', '2026-12-02')).toBe('23 nov – 29 nov')
  })

  it('labels the sets of an exercise, equal ones in a row counted once', () => {
    const set = (reps: string, load: string) => ({ reps, load })
    expect(
      setGroups([set('10', '40'), set('8', '42,5'), set('8', '42,5'), set('', ''), set('12', '')]),
    ).toEqual([
      { label: '10 × 40 kg', count: 1 },
      { label: '8 × 42,5 kg', count: 2 },
      { label: '12 reps', count: 1 },
    ])
  })
})
