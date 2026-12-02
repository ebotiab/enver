import { describe, expect, test } from 'vitest'

import type { ShoppingList, Task, Today } from '../api/client'
import { overlayChecks, overlayShopping, overlayTasks, overlayToday } from './overlay'
import type { Change } from './queue'

const DAY = '2026-11-30'

const task = (id: number, done = false): Task => ({
  id,
  title: `Tarea ${id}`,
  notes: '',
  due_on: DAY,
  done,
  done_at: null,
  repeat: null,
})

describe('overlayTasks', () => {
  test('shows the waiting tick, and the last one when there are several', () => {
    const tasks = [task(1), task(2, true)]
    const changes: Change[] = [
      { kind: 'task', taskId: 1, done: true },
      { kind: 'task', taskId: 2, done: false },
      { kind: 'task', taskId: 2, done: true },
    ]
    expect(overlayTasks(tasks, changes).map((t) => t.done)).toEqual([true, true])
  })

  test('gives the same list back when nothing waits for it', () => {
    const tasks = [task(1)]
    expect(overlayTasks(tasks, [])).toBe(tasks)
    expect(overlayTasks(tasks, [{ kind: 'task', taskId: 9, done: true }])).toBe(tasks)
    expect(overlayTasks(tasks, [{ kind: 'task', taskId: 1, done: false }])).toBe(tasks)
  })
})

describe('overlayToday', () => {
  const habit = (id: number, done = false) => ({ id, name: `Hábito ${id}`, done })
  const today = { date: DAY, tasks: [task(1)], habits: [habit(5), habit(6, true)] } as Today

  test('ticks the tasks and the habits of that day', () => {
    const next = overlayToday(today, [
      { kind: 'task', taskId: 1, done: true },
      { kind: 'habit', habitId: 5, day: DAY, done: true },
      { kind: 'habit', habitId: 6, day: DAY, done: false },
    ])
    expect(next.tasks.map((t) => t.done)).toEqual([true])
    expect(next.habits.map((h) => h.done)).toEqual([true, false])
  })

  test('a habit ticked on another day does not show today', () => {
    expect(
      overlayToday(today, [{ kind: 'habit', habitId: 5, day: '2026-11-29', done: true }]),
    ).toBe(today)
  })

  test('leaves what the server said untouched', () => {
    overlayToday(today, [{ kind: 'task', taskId: 1, done: true }])
    expect(today.tasks[0]?.done).toBe(false)
  })
})

describe('overlayChecks', () => {
  const checks = [
    { habit_id: 5, day: '2026-11-29' },
    { habit_id: 6, day: DAY },
  ]

  test('adds a waiting tick and takes out a waiting untick', () => {
    expect(
      overlayChecks(checks, [
        { kind: 'habit', habitId: 5, day: DAY, done: true },
        { kind: 'habit', habitId: 6, day: DAY, done: false },
      ]),
    ).toEqual([
      { habit_id: 5, day: '2026-11-29' },
      { habit_id: 5, day: DAY },
    ])
  })

  test('does not add a tick that is already there', () => {
    expect(overlayChecks(checks, [{ kind: 'habit', habitId: 6, day: DAY, done: true }])).toBe(
      checks,
    )
    expect(overlayChecks(checks, [])).toBe(checks)
  })
})

describe('overlayShopping', () => {
  const line = (key: string, checked = false) => ({ key, name: key, checked })
  const extra = (id: number, checked = false) => ({
    id,
    name: `Cosa ${id}`,
    checked,
    section_id: null,
  })
  const list = {
    week_start: DAY,
    lines: [line('lentejas|g'), line('sal|', true)],
    extras: [extra(5)],
    sections: [],
    groups: [
      { section_id: 1, name: 'Despensa', lines: [line('lentejas|g')], extras: [] },
      { section_id: null, name: 'Sin sección', lines: [line('sal|', true)], extras: [extra(5)] },
    ],
  } as unknown as ShoppingList

  test('ticks a line and a thing added by hand, in the list and under their sections', () => {
    const next = overlayShopping(list, [
      { kind: 'line', week: DAY, key: 'lentejas|g', checked: true },
      { kind: 'extra', extraId: 5, name: 'Cosa 5', checked: true },
    ])
    expect(next.lines.map((l) => l.checked)).toEqual([true, true])
    expect(next.extras.map((e) => e.checked)).toEqual([true])
    expect(next.groups[0]?.lines.map((l) => l.checked)).toEqual([true])
    expect(next.groups[1]?.extras.map((e) => e.checked)).toEqual([true])
  })

  test('unticks too', () => {
    const next = overlayShopping(list, [{ kind: 'line', week: DAY, key: 'sal|', checked: false }])
    expect(next.lines.map((l) => l.checked)).toEqual([false, false])
    expect(next.groups[1]?.lines.map((l) => l.checked)).toEqual([false])
  })

  test('a line ticked in another week does not show in this one', () => {
    expect(
      overlayShopping(list, [
        { kind: 'line', week: '2026-12-07', key: 'lentejas|g', checked: true },
      ]),
    ).toBe(list)
  })

  test('gives the same list back when nothing waits for it', () => {
    expect(overlayShopping(list, [])).toBe(list)
    expect(overlayShopping(list, [{ kind: 'task', taskId: 1, done: true }])).toBe(list)
  })
})
