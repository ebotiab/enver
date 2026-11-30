import { describe, expect, it } from 'vitest'

import type { Exercise } from '../../api/client'
import {
  DEFAULT_REST_SECONDS,
  advanceRest,
  clearSession,
  finish,
  goTo,
  loadSession,
  progress,
  restLeft,
  saveSession,
  setsOf,
  skipRest,
  startSession,
  tickSet,
  workedMinutes,
  type GuidedSession,
} from './guided'

function exercise(fields: Partial<Exercise> = {}): Exercise {
  return { name: 'Press', sets: 3, reps: '10', load: '', rest_seconds: 90, notes: '', ...fields }
}

const T0 = Date.parse('2026-11-30T10:00:00+01:00')
const exercises = [exercise(), exercise({ name: 'Remo', sets: 2, rest_seconds: null })]

/** A clock the test moves by hand: nothing ticks unless the test says so. */
function clock(start: number) {
  let now = start
  return {
    now: () => now,
    advance: (seconds: number) => {
      now += seconds * 1000
    },
  }
}

describe('setsOf', () => {
  it('counts an exercise without sets as one', () => {
    expect(setsOf(exercise({ sets: 4 }))).toBe(4)
    expect(setsOf(exercise({ sets: null }))).toBe(1)
    expect(setsOf(exercise({ sets: 0 }))).toBe(1)
  })
})

describe('the rest', () => {
  it('starts when a set is ticked, with the exercise rest', () => {
    const session = tickSet(startSession(1, '2026-11-30', T0), exercises, 0, 1, T0)
    expect(session.done).toEqual([1, 0])
    expect(restLeft(session, T0)).toBe(90)
  })

  it('takes a default when the exercise gives no rest', () => {
    let session = goTo(startSession(1, '2026-11-30', T0), exercises, 1)
    session = tickSet(session, exercises, 1, 1, T0)
    expect(restLeft(session, T0)).toBe(DEFAULT_REST_SECONDS)
  })

  it('keeps counting real time while the tab is hidden and nothing ticks', () => {
    const time = clock(T0)
    const session = tickSet(startSession(1, '2026-11-30', time.now()), exercises, 0, 1, time.now())
    time.advance(5)
    expect(restLeft(session, time.now())).toBe(85)
    // The tab goes to the background: no interval runs for a minute. The phone comes back.
    time.advance(60)
    expect(restLeft(session, time.now())).toBe(25)
    time.advance(600)
    expect(restLeft(session, time.now())).toBe(0)
  })

  it('ends once, telling the caller so', () => {
    const session = tickSet(startSession(1, '2026-11-30', T0), exercises, 0, 1, T0)
    expect(advanceRest(session, T0 + 30_000)).toEqual({ session, ended: false })
    const later = advanceRest(session, T0 + 90_000)
    expect(later.ended).toBe(true)
    expect(later.session.restEndsAt).toBeNull()
    expect(advanceRest(later.session, T0 + 99_000).ended).toBe(false)
  })

  it('can be skipped', () => {
    const session = skipRest(tickSet(startSession(1, '2026-11-30', T0), exercises, 0, 1, T0))
    expect(restLeft(session, T0)).toBe(0)
  })

  it('does not start after the last set of the routine', () => {
    let session = startSession(1, '2026-11-30', T0)
    session = tickSet(session, exercises, 0, 3, T0)
    session = tickSet(session, exercises, 1, 2, T0)
    expect(session.restEndsAt).toBeNull()
    expect(progress(session, exercises)).toEqual({ done: 5, total: 5 })
  })

  it('stops when a set is unticked', () => {
    let session = tickSet(startSession(1, '2026-11-30', T0), exercises, 0, 2, T0)
    session = tickSet(session, exercises, 0, 2, T0)
    expect(session.done).toEqual([1, 0])
    expect(session.restEndsAt).toBeNull()
  })
})

describe('ticking sets', () => {
  it('ticks up to the tapped set, and a tapped done set unticks from there', () => {
    let session = tickSet(startSession(1, '2026-11-30', T0), exercises, 0, 2, T0)
    expect(session.done).toEqual([2, 0])
    session = tickSet(session, exercises, 0, 2, T0)
    expect(session.done).toEqual([1, 0])
    session = tickSet(session, exercises, 0, 1, T0)
    expect(session.done).toEqual([0, 0])
    session = tickSet(session, exercises, 0, 9, T0)
    expect(session.done).toEqual([3, 0])
  })

  it('moves between exercises without losing the sets', () => {
    let session = tickSet(startSession(1, '2026-11-30', T0), exercises, 0, 2, T0)
    session = goTo(session, exercises, 1)
    expect(session.current).toBe(1)
    session = goTo(session, exercises, 7)
    expect(session.current).toBe(1)
    expect(session.done).toEqual([2, 0])
  })
})

describe('finishing', () => {
  it('counts the real minutes, at least one', () => {
    const session = startSession(1, '2026-11-30', T0)
    expect(workedMinutes(finish(session, T0 + 47 * 60_000 + 20_000))).toBe(47)
    expect(workedMinutes(finish(session, T0 + 5_000))).toBe(1)
  })

  it('stops the rest', () => {
    const session = tickSet(startSession(1, '2026-11-30', T0), exercises, 0, 1, T0)
    const ended = finish(session, T0 + 1000)
    expect(ended.endedAt).toBe(T0 + 1000)
    expect(ended.restEndsAt).toBeNull()
  })
})

describe('what is kept between visits', () => {
  function memory(): Storage {
    const items = new Map<string, string>()
    return {
      get length() {
        return items.size
      },
      clear: () => items.clear(),
      getItem: (key) => items.get(key) ?? null,
      key: (index) => [...items.keys()][index] ?? null,
      removeItem: (key) => void items.delete(key),
      setItem: (key, value) => void items.set(key, value),
    }
  }

  it('keeps each routine apart', () => {
    const storage = memory()
    const gym = tickSet(startSession(1, '2026-11-30', T0), exercises, 0, 2, T0)
    const knee = startSession(2, '2026-11-30', T0)
    saveSession(storage, 7, gym)
    saveSession(storage, 7, knee)
    clearSession(storage, 7, 2)
    expect(loadSession(storage, 7, 1, T0)).toEqual(gym)
    expect(loadSession(storage, 7, 2, T0)).toBeNull()
  })

  it('belongs to the person signed in', () => {
    const storage = memory()
    saveSession(storage, 7, startSession(1, '2026-11-30', T0))
    expect(loadSession(storage, 8, 1, T0)).toBeNull()
  })

  it('forgets a workout left half done the day before', () => {
    const storage = memory()
    saveSession(storage, 7, startSession(1, '2026-11-30', T0))
    expect(loadSession(storage, 7, 1, T0 + 11 * 3600_000)).not.toBeNull()
    expect(loadSession(storage, 7, 1, T0 + 13 * 3600_000)).toBeNull()
  })

  it('ignores what it cannot read', () => {
    const storage = memory()
    storage.setItem('enver:entreno:7:1', '{not json')
    expect(loadSession(storage, 7, 1, T0)).toBeNull()
    storage.setItem('enver:entreno:7:1', JSON.stringify({ routineId: 1 }))
    expect(loadSession(storage, 7, 1, T0)).toBeNull()
  })

  it('works without storage at all', () => {
    const session: GuidedSession = startSession(1, '2026-11-30', T0)
    expect(() => saveSession(null, 7, session)).not.toThrow()
    expect(loadSession(null, 7, 1, T0)).toBeNull()
    expect(() => clearSession(null, 7, 1)).not.toThrow()
  })
})
