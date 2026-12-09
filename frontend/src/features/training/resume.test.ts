import { describe, expect, it } from 'vitest'

import { saveSession, startSession, type GuidedSession } from './guided'
import { bringsBack, leave, reopen, restOverShown, restToResume } from './resume'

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

describe('a set by time counting when the screen opens again', () => {
  const counting = { index: 1, number: 2, endsAt: T0 + 30_000, seconds: 30 }
  const kept = { ...startSession(1, '2026-12-08', T0), done: [4, 1], current: 1, counting }

  it('goes on counting while its time is not up', () => {
    const opened = reopen(kept, 1, '2026-12-08', T0 + 12_000)
    expect(opened.session.counting).toEqual(counting)
    expect(opened.restEnd).toBeNull()
  })

  it('is over when its time went by, left to tick by hand, and says nothing of a rest', () => {
    for (const at of [T0 + 30_000, T0 + 600_000]) {
      const opened = reopen(kept, 1, '2026-12-08', at)
      expect(opened.session.counting).toBeUndefined()
      expect(opened.session.done).toEqual([4, 1])
      expect(opened.session.restEndsAt).toBeNull()
      expect(opened.restEnd).toBeNull()
    }
  })
})

describe('the word that a rest is over', () => {
  it('is said up to an hour after the rest ended, and never after', () => {
    const end = { at: T0, late: true }
    expect(restOverShown(end, T0 + 59 * 60_000)).toBe(true)
    expect(restOverShown(end, T0 + 60 * 60_000 - 1)).toBe(true)
    expect(restOverShown(end, T0 + 60 * 60_000)).toBe(false)
    expect(restOverShown(end, T0 + 3 * 3600_000)).toBe(false)
    // Seen at once or not, the same.
    expect(restOverShown({ at: T0, late: false }, T0 + 2 * 3600_000)).toBe(false)
    expect(restOverShown(null, T0)).toBe(false)
  })

  it('is not mentioned on opening past the same hour', () => {
    const kept = { ...resting(1, 0), restEndsAt: T0 }
    expect(reopen(kept, 1, '2026-12-08', T0 + 59 * 60_000).restEnd).toEqual({ at: T0, late: true })
    expect(reopen(kept, 1, '2026-12-08', T0 + 60 * 60_000).restEnd).toBeNull()
  })
})
