import { describe, expect, it } from 'vitest'

import { saveSession, startSession, type GuidedSession } from './guided'
import { bringsBack, leave, reopen, restToResume } from './resume'

const T0 = 1_700_000_000_000

function memory(): Storage {
  const items = new Map<string, string>()
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
    clear: () => items.clear(),
    key: (index) => [...items.keys()][index] ?? null,
    get length() {
      return items.size
    },
  }
}

/** A workout of `routineId` with a rest that ends `seconds` after T0. */
function resting(routineId: number, seconds: number): GuidedSession {
  return {
    ...startSession(routineId, '2026-12-08', T0),
    done: [1],
    restEndsAt: T0 + seconds * 1000,
  }
}

describe('bringing the person back to a rest', () => {
  it('brings back only to a rest still running, of a workout not finished', () => {
    expect(bringsBack(resting(1, 90), T0 + 30_000)).toBe(true)
    expect(bringsBack(resting(1, 90), T0 + 90_000)).toBe(false)
    expect(bringsBack({ ...resting(1, 90), restEndsAt: null }, T0)).toBe(false)
    expect(bringsBack({ ...resting(1, 90), endedAt: T0 }, T0)).toBe(false)
  })

  it('never brings back to the rest the person left, but does to the next one', () => {
    const left = leave(resting(1, 90))
    expect(left.leftDuringRest).toBe(T0 + 90_000)
    expect(bringsBack(left, T0)).toBe(false)
    expect(bringsBack({ ...left, restEndsAt: T0 + 200_000 }, T0)).toBe(true)
    // Leaving without a rest marks nothing.
    const still = { ...resting(1, 90), restEndsAt: null }
    expect(leave(still)).toBe(still)
  })

  it('finds the routine of the running rest among those kept, for this person only', () => {
    const storage = memory()
    expect(restToResume(storage, 1, T0)).toBeNull()
    saveSession(storage, 1, { ...resting(3, 90), restEndsAt: null })
    saveSession(storage, 2, resting(4, 90))
    expect(restToResume(storage, 1, T0)).toBeNull()
    saveSession(storage, 1, resting(5, 90))
    storage.setItem('enver:entreno:1:x', '{}')
    storage.setItem('enver:temporizador-iphone', '{"on":true}')
    expect(restToResume(storage, 1, T0 + 10_000)).toBe(5)
    expect(restToResume(storage, 2, T0 + 10_000)).toBe(4)
    // Over, or of a workout forgotten long ago: nothing.
    expect(restToResume(storage, 1, T0 + 90_000)).toBeNull()
    expect(restToResume(storage, 1, T0 + 3 * 24 * 3600_000)).toBeNull()
  })

  it('opens the workout again forgetting it was left, with a rest that ran out as over', () => {
    const left = leave(resting(1, 90))
    const running = reopen(left, 1, '2026-12-08', T0 + 10_000)
    expect(running.session.leftDuringRest).toBeUndefined()
    expect(running.session.restEndsAt).toBe(T0 + 90_000)
    expect(running.restEnd).toBeNull()
    const over = reopen(left, 1, '2026-12-08', T0 + 120_000)
    expect(over.session.restEndsAt).toBeNull()
    expect(over.restEnd).toEqual({ at: T0 + 90_000, late: true })
    // A new workout, with a key of its own (each start makes a different one).
    expect(reopen(null, 1, '2026-12-08', T0).session).toEqual({
      ...startSession(1, '2026-12-08', T0),
      saveKey: expect.stringMatching(/^[0-9a-f-]{36}$/),
    })
  })
})
