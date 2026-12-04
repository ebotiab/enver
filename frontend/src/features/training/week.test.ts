import { describe, expect, it } from 'vitest'

import type { Routine, Workout } from '../../api/client'
import {
  dayEntries,
  dayName,
  formatWeekSummary,
  pictureStrip,
  todayRest,
  weekPlan,
  weekSummary,
  workoutResult,
} from './week'

const MONDAY = '2026-11-30'
const WEDNESDAY = '2026-12-02'

function routine(id: number, name: string, weekdays: number[], extra: Partial<Routine> = {}) {
  return {
    id,
    name,
    notes: '',
    weekdays,
    target_minutes: 45,
    paused: false,
    pause_note: '',
    position: id,
    exercises: [],
    ...extra,
  } satisfies Routine
}

function workout(id: number, day: string, extra: Partial<Workout> = {}): Workout {
  return {
    id,
    routine_id: null,
    day,
    title: 'Entreno',
    status: 'done',
    minutes: 40,
    effort: null,
    pain: null,
    notes: '',
    ...extra,
  }
}

const gym = routine(1, 'Gimnasio', [1, 3, 5])
const knee = routine(2, 'Rodilla', [1, 2, 3, 4, 5, 6, 7])
const run = routine(3, 'Trote', [2, 4], { paused: true, pause_note: 'Hasta que lo diga el fisio' })

function stateOf(days: ReturnType<typeof weekPlan>, day: string, routineId: number) {
  return days
    .find((candidate) => candidate.day === day)
    ?.planned.find((entry) => entry.routine.id === routineId)?.state
}

describe('the week plan', () => {
  it('puts each routine on its weekdays, Monday to Sunday', () => {
    const days = weekPlan(MONDAY, [gym, knee, run], [], WEDNESDAY)
    expect(days.map((day) => day.day)).toEqual([
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
    ])
    expect(days.map((day) => day.planned.map((entry) => entry.routine.name))).toEqual([
      ['Gimnasio', 'Rodilla'],
      ['Rodilla', 'Trote'],
      ['Gimnasio', 'Rodilla'],
      ['Rodilla', 'Trote'],
      ['Gimnasio', 'Rodilla'],
      ['Rodilla'],
      ['Rodilla'],
    ])
  })

  it('tells past, today and future apart for what is not logged', () => {
    const days = weekPlan(MONDAY, [gym], [], WEDNESDAY)
    expect(stateOf(days, MONDAY, gym.id)).toBe('missed')
    expect(stateOf(days, WEDNESDAY, gym.id)).toBe('due')
    expect(stateOf(days, '2026-12-04', gym.id)).toBe('upcoming')
  })

  it('keeps routines independent: logging one never marks another as done', () => {
    const logged = workout(10, WEDNESDAY, { routine_id: gym.id, title: 'Gimnasio' })
    const days = weekPlan(MONDAY, [gym, knee], [logged], WEDNESDAY)
    const wednesday = days.find((day) => day.day === WEDNESDAY)
    expect(wednesday?.planned).toEqual([
      { routine: gym, state: 'logged', workout: logged },
      { routine: knee, state: 'due' },
    ])
    expect(wednesday?.others).toEqual([])
    // The same routine on another day is not done either.
    expect(stateOf(days, MONDAY, gym.id)).toBe('missed')
  })

  it('never shows a paused routine as pending, nor as done', () => {
    const days = weekPlan(MONDAY, [gym, run], [], '2026-12-03')
    expect(stateOf(days, '2026-12-01', run.id)).toBe('paused')
    expect(stateOf(days, '2026-12-03', run.id)).toBe('paused')
    expect(weekSummary(days)).toEqual({ done: 0, total: 3, minutes: 0 })
  })

  it('lists apart the workouts that are not the log of a planned routine', () => {
    const walk = workout(11, '2026-12-01', { title: 'Paseo' })
    // Gym is not planned on Tuesday: doing it then does not answer for Monday or Wednesday.
    const extraGym = workout(12, '2026-12-01', { routine_id: gym.id, title: 'Gimnasio' })
    const days = weekPlan(MONDAY, [gym], [extraGym, walk], WEDNESDAY)
    expect(days.find((day) => day.day === '2026-12-01')?.others).toEqual([extraGym, walk])
    expect(stateOf(days, MONDAY, gym.id)).toBe('missed')
    expect(stateOf(days, WEDNESDAY, gym.id)).toBe('due')
  })

  it('lets a second log of the same routine on a day show as another workout', () => {
    const morning = workout(13, MONDAY, { routine_id: knee.id })
    const evening = workout(14, MONDAY, { routine_id: knee.id })
    const [monday] = weekPlan(MONDAY, [knee], [evening, morning], WEDNESDAY)
    expect(monday?.planned[0]?.workout).toBe(evening)
    expect(monday?.others).toEqual([morning])
  })
})

describe('the week summary', () => {
  it('counts the planned sessions done and the minutes of everything performed', () => {
    const days = weekPlan(
      MONDAY,
      [gym, knee, run],
      [
        workout(1, MONDAY, { routine_id: gym.id, minutes: 50 }),
        workout(2, MONDAY, { routine_id: knee.id, status: 'adapted', minutes: 12 }),
        workout(3, '2026-12-01', { routine_id: knee.id, status: 'skipped', minutes: 10 }),
        workout(4, '2026-12-01', { title: 'Paseo', minutes: 70 }),
      ],
      WEDNESDAY,
    )
    // Gym three days and knee seven; the paused run is left out of the total.
    expect(weekSummary(days)).toEqual({ done: 2, total: 10, minutes: 132 })
  })

  it('still counts a session done with a routine that was paused later', () => {
    const days = weekPlan(
      MONDAY,
      [run],
      [workout(1, '2026-12-01', { routine_id: run.id, minutes: 20 })],
      WEDNESDAY,
    )
    expect(weekSummary(days)).toEqual({ done: 1, total: 1, minutes: 20 })
  })

  it('reads as a short line', () => {
    expect(formatWeekSummary({ done: 3, total: 5, minutes: 132 })).toBe('3 de 5 sesiones, 132 min')
    expect(formatWeekSummary({ done: 0, total: 1, minutes: 0 })).toBe('0 de 1 sesión')
    expect(formatWeekSummary({ done: 0, total: 0, minutes: 30 })).toBe('30 min')
    expect(formatWeekSummary({ done: 0, total: 0, minutes: 0 })).toBe('Sin sesiones planificadas')
  })
})

describe('the result of a workout', () => {
  it('says how it went and for how long', () => {
    expect(workoutResult(workout(1, MONDAY, { minutes: 45 }))).toBe('Hecho, 45 min')
    expect(workoutResult(workout(2, MONDAY, { status: 'skipped', minutes: null }))).toBe('No hecho')
  })
})

describe('the marks of a day', () => {
  it('gives each routine and each other workout its own mark', () => {
    const days = weekPlan(
      MONDAY,
      [gym, knee, run],
      [
        workout(1, MONDAY, { routine_id: gym.id }),
        workout(2, MONDAY, { routine_id: knee.id, status: 'skipped' }),
        workout(3, '2026-12-01', { title: 'Paseo' }),
      ],
      WEDNESDAY,
    )
    const marks = days.map((day) => dayEntries(day).map((entry) => [entry.name, entry.mark]))
    expect(marks.slice(0, 4)).toEqual([
      [
        ['Gimnasio', 'done'],
        ['Rodilla', 'skipped'],
      ],
      [
        ['Rodilla', 'missed'],
        ['Trote', 'paused'],
        ['Paseo', 'done'],
      ],
      [
        ['Gimnasio', 'due'],
        ['Rodilla', 'due'],
      ],
      [
        ['Rodilla', 'upcoming'],
        ['Trote', 'paused'],
      ],
    ])
  })

  it('names a day for a screen reader, with each state in words', () => {
    const days = weekPlan(MONDAY, [gym, knee], [workout(1, MONDAY, { routine_id: gym.id })], MONDAY)
    expect(dayName(days[0]!, MONDAY)).toBe('Lunes 30 nov, hoy: Gimnasio, hecho; Rodilla, pendiente')
    const rest = weekPlan(MONDAY, [], [], MONDAY)
    expect(dayName(rest[1]!, MONDAY)).toBe('Martes 1 dic: descanso')
  })
})

describe('today when nothing is left to do', () => {
  it('tells a day done from one on hold and one of rest', () => {
    const logged = workout(1, MONDAY, { routine_id: gym.id })
    const [done] = weekPlan(MONDAY, [gym], [logged], MONDAY)
    expect(todayRest(done!)).toBe('done')
    const [paused] = weekPlan(MONDAY, [{ ...gym, paused: true }], [], MONDAY)
    expect(todayRest(paused!)).toBe('paused')
    const [rest] = weekPlan(MONDAY, [], [], MONDAY)
    expect(todayRest(rest!)).toBe('rest')
    const [due] = weekPlan(MONDAY, [gym], [], MONDAY)
    expect(todayRest(due!)).toBeNull()
  })
})

describe('the pictures of a routine', () => {
  it('shows them all up to the limit, and a count of the rest beyond it', () => {
    expect(pictureStrip([1, 2, 3], 5)).toEqual({ shown: [1, 2, 3], more: 0 })
    expect(pictureStrip([1, 2, 3, 4, 5], 5)).toEqual({ shown: [1, 2, 3, 4, 5], more: 0 })
    expect(pictureStrip([1, 2, 3, 4, 5, 6, 7, 8], 5)).toEqual({ shown: [1, 2, 3, 4], more: 4 })
  })
})
