import { describe, expect, test } from 'vitest'

import {
  add,
  dismissed,
  EMPTY,
  GIVE_UP_MS,
  goesOn,
  held,
  outcomeOf,
  ownedBy,
  parse,
  settle,
  waitingCount,
  type Change,
  type Pending,
  type Queue,
} from './queue'

const NOW = Date.parse('2026-11-30T10:00:00Z')

const line = (checked: boolean, key = 'lentejas|g'): Change => ({
  kind: 'line',
  week: '2026-11-30',
  key,
  checked,
})

const pending = (id: string, change: Change, fields: Partial<Pending> = {}): Pending => ({
  id,
  userId: 1,
  change,
  label: 'Lentejas',
  at: NOW,
  waited: false,
  ...fields,
})

const ids = (queue: Queue) => queue.pending.map((waiting) => waiting.id)

describe('add', () => {
  test('puts changes in the order they were made', () => {
    const queue = add(
      add(EMPTY, pending('a', line(true)), null),
      pending('b', line(true, 'sal|')),
      null,
    )
    expect(ids(queue)).toEqual(['a', 'b'])
  })

  test('the last change to one thing replaces the one that has not left yet', () => {
    const queue = add(add(EMPTY, pending('a', line(true)), null), pending('b', line(false)), null)
    expect(queue.pending).toEqual([pending('b', line(false))])
  })

  test('a change being sent is not replaced: the new one goes after it', () => {
    const queue = add(add(EMPTY, pending('a', line(true)), null), pending('b', line(false)), 'a')
    expect(ids(queue)).toEqual(['a', 'b'])
  })

  test('the same habit on two days, and a task and a habit with the same number, are different things', () => {
    const monday: Change = { kind: 'habit', habitId: 5, day: '2026-11-30', done: true }
    const tuesday: Change = { kind: 'habit', habitId: 5, day: '2026-12-01', done: true }
    const task: Change = { kind: 'task', taskId: 5, done: true }
    const extra: Change = { kind: 'extra', extraId: 5, name: 'Pilas', checked: true }
    let queue = EMPTY
    for (const [id, change] of Object.entries({ monday, tuesday, task, extra })) {
      queue = add(queue, pending(id, change), null)
    }
    expect(ids(queue)).toEqual(['monday', 'tuesday', 'task', 'extra'])
  })
})

describe('outcomeOf', () => {
  test('an answer that takes it, none, an ended session, a failure and a refusal', () => {
    expect(outcomeOf(200)).toBe('sent')
    expect(outcomeOf(204)).toBe('sent')
    expect(outcomeOf(null)).toBe('offline')
    expect(outcomeOf(401)).toBe('signed-out')
    expect([500, 503, 408, 429].map(outcomeOf)).toEqual(['retry', 'retry', 'retry', 'retry'])
    expect([404, 422, 403].map(outcomeOf)).toEqual(['refused', 'refused', 'refused'])
  })
})

describe('settle', () => {
  const queue = add(
    add(EMPTY, pending('a', line(true)), null),
    pending('b', line(true, 'sal|')),
    null,
  )

  test('a change that was sent leaves the queue', () => {
    expect(ids(settle(queue, 'a', 'sent', NOW))).toEqual(['b'])
  })

  test('without a connection, signed out, or with the server failing, everything waits in order', () => {
    expect(settle(queue, 'a', 'offline', NOW)).toBe(queue)
    expect(settle(queue, 'a', 'signed-out', NOW)).toBe(queue)
    expect(settle(queue, 'a', 'retry', NOW)).toBe(queue)
  })

  test('a refused change leaves the queue and is noted with its name', () => {
    const after = settle(queue, 'a', 'refused', NOW)
    expect(ids(after)).toEqual(['b'])
    expect(after.refused).toEqual([{ id: 'a', userId: 1, label: 'Lentejas' }])
  })

  test('a server that fails is not a refusal, however many times it is tried', () => {
    let after = queue
    for (let attempt = 0; attempt < 20; attempt++)
      after = settle(after, 'a', 'retry', NOW + attempt)
    expect(after).toBe(queue)
  })

  test('a change that waited a whole day for a failing server is given up on, and told', () => {
    const after = settle(queue, 'a', 'retry', NOW + GIVE_UP_MS)
    expect(ids(after)).toEqual(['b'])
    expect(after.refused).toEqual([{ id: 'a', userId: 1, label: 'Lentejas' }])
    // Without a connection it is nobody's fault: it waits as long as it takes.
    expect(settle(queue, 'a', 'offline', NOW + 30 * GIVE_UP_MS)).toBe(queue)
  })

  test('a change that was not sent is dropped if the same thing was set again since', () => {
    // 'a' was being sent when the person unticked the line: 'c' went in after it.
    const undone = add(queue, pending('c', line(false)), 'a')
    expect(ids(undone)).toEqual(['a', 'b', 'c'])
    for (const outcome of ['offline', 'retry', 'signed-out'] as const) {
      const after = settle(undone, 'a', outcome, NOW)
      expect(ids(after)).toEqual(['b', 'c'])
      expect(after.refused).toEqual([])
    }
  })

  test('an answer for a change that is no longer there changes nothing', () => {
    expect(settle(queue, 'gone', 'sent', NOW)).toBe(queue)
  })
})

describe('goesOn', () => {
  test('sending goes on after an answer about the change, and stops when there was none', () => {
    expect((['sent', 'refused'] as const).map(goesOn)).toEqual([true, true])
    expect((['offline', 'signed-out', 'retry'] as const).map(goesOn)).toEqual([false, false, false])
  })
})

describe('ownedBy', () => {
  test('gives an account only its own changes', () => {
    const queue = add(
      add(EMPTY, pending('a', line(true)), null),
      pending('b', line(true, 'sal|'), { userId: 2 }),
      null,
    )
    expect(ids(ownedBy(queue, 1))).toEqual(['a'])
    expect(ids(ownedBy(queue, 3))).toEqual([])
  })

  test('nor is one account told what the server refused to another', () => {
    const queue = settle(add(EMPTY, pending('a', line(true)), null), 'a', 'refused', NOW)
    expect(ownedBy(queue, 1).refused).toHaveLength(1)
    expect(ownedBy(queue, 2).refused).toEqual([])
  })
})

describe('parse', () => {
  test('reads back what was written', () => {
    const queue = add(EMPTY, pending('a', line(true)), null)
    expect(parse(JSON.stringify(queue))).toEqual(queue)
  })

  test('anything else is an empty queue', () => {
    expect(parse(null)).toEqual(EMPTY)
    expect(parse('not json')).toEqual(EMPTY)
    expect(parse('{"pending": 3}')).toEqual(EMPTY)
  })

  test('drops a change of a kind this version cannot send, and keeps the rest', () => {
    const queue = add(EMPTY, pending('a', line(true)), null)
    const unknown = { ...pending('z', line(true)), change: { kind: 'recipe', recipeId: 1 } }
    const text = JSON.stringify({ pending: [unknown, ...queue.pending], refused: [] })
    expect(parse(text)).toEqual(queue)
  })
})

describe('dismissed', () => {
  test('forgets what was refused and keeps what waits', () => {
    const queue = settle(
      add(add(EMPTY, pending('a', line(true)), null), pending('b', line(true, 'sal|')), null),
      'a',
      'refused',
      NOW,
    )
    expect(dismissed(queue)).toEqual({ pending: queue.pending, refused: [] })
  })
})

describe('held and waitingCount', () => {
  test('a change just made is not said to wait until sending it stopped', () => {
    const queue = add(EMPTY, pending('a', line(true)), null)
    expect(waitingCount(queue)).toBe(0)
    expect(waitingCount(held(queue))).toBe(1)
  })

  test('holding twice changes nothing', () => {
    const once = held(add(EMPTY, pending('a', line(true)), null))
    expect(held(once)).toBe(once)
    expect(held(EMPTY)).toBe(EMPTY)
  })
})
