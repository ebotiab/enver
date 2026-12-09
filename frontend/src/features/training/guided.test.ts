import { describe, expect, it, vi } from 'vitest'

import type { Exercise } from '../../api/client'
import {
  DEFAULT_REST_SECONDS,
  newSaveKey,
  addSet,
  advanceRest,
  clearSession,
  doneSets,
  editSet,
  elapsed,
  exerciseState,
  exercisesDone,
  finish,
  goTo,
  loadSession,
  loggedSets,
  underAMinute,
  withDetails,
  movedKg,
  progress,
  restLeft,
  saveSession,
  setsOf,
  shownSets,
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

/** A storage in memory, as the browser's would be. */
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

describe('the numbers of each set', () => {
  const defaults = [
    [
      { reps: '10', load: '40' },
      { reps: '10', load: '40' },
      { reps: '8', load: '37,5' },
    ],
    [
      { reps: '12', load: '' },
      { reps: '12', load: '' },
    ],
  ]
  const shown = (session: GuidedSession, index: number) =>
    shownSets(session, exercises, index, defaults[index] ?? [])

  it('shows the defaults until something is corrected', () => {
    const session = startSession(1, '2026-11-30', T0)
    expect(shown(session, 0)).toEqual(defaults[0])
  })

  it('logs the sets ticked with what they showed, without touching a number', () => {
    let session = startSession(1, '2026-11-30', T0)
    session = tickSet(session, exercises, 0, 3, T0, shown(session, 0))
    session = tickSet(session, exercises, 1, 1, T0, shown(session, 1))
    expect(doneSets(session, exercises, defaults)).toEqual([
      { exercise: 'Press', sets: defaults[0] },
      { exercise: 'Remo', sets: [{ reps: '12', load: '' }] },
    ])
    // A ticked set keeps its numbers even if the defaults change afterwards.
    const later = [[{ reps: '5', load: '20' }], []]
    expect(doneSets(session, exercises, later)[0]?.sets).toEqual(defaults[0])
  })

  it('takes a new load to the sets after it that are not ticked', () => {
    let session = startSession(1, '2026-11-30', T0)
    session = tickSet(session, exercises, 0, 1, T0, shown(session, 0))
    session = editSet(session, exercises, 0, 2, { load: '42,5' }, shown(session, 0))
    expect(shown(session, 0)).toEqual([
      { reps: '10', load: '40' },
      { reps: '10', load: '42,5' },
      { reps: '8', load: '42,5' },
    ])
    // Reps stay where they are changed.
    session = editSet(session, exercises, 0, 2, { reps: '9' }, shown(session, 0))
    expect(shown(session, 0).map((set) => set.reps)).toEqual(['10', '9', '8'])
    // A ticked set before it keeps its load.
    session = editSet(session, exercises, 0, 1, { load: '45' }, shown(session, 0))
    expect(shown(session, 0).map((set) => set.load)).toEqual(['45', '45', '45'])
  })

  it('keeps only what was corrected, so a default that arrives later still shows', () => {
    // Before the last session is known, loads show empty.
    const blank = defaults.map((sets) => sets.map((set) => ({ ...set, load: '' })))
    let session = startSession(1, '2026-11-30', T0)
    const before = shownSets(session, exercises, 0, blank[0] ?? [])
    session = editSet(session, exercises, 0, 2, { reps: '11' }, before)
    // Then the defaults arrive: the reps corrected stay, the load comes from the defaults.
    expect(shown(session, 0)).toEqual([
      { reps: '10', load: '40' },
      { reps: '11', load: '40' },
      { reps: '8', load: '37,5' },
    ])
  })

  it('opens the numbers kept by the first version of this screen', () => {
    const storage = memory()
    const first = {
      ...startSession(1, '2026-11-30', T0),
      done: [1],
      entries: [[{ reps: '7', load: '40' }]],
      extra: [1],
    }
    storage.setItem('enver:entreno:7:1', JSON.stringify(first))
    const session = loadSession(storage, 7, 1, T0)
    expect(session && shown(session, 0)[0]).toEqual({ reps: '7', load: '40' })
  })

  it('leaves a ticked set alone when an earlier one changes its load', () => {
    let session = startSession(1, '2026-11-30', T0)
    session = tickSet(session, exercises, 0, 2, T0, shown(session, 0))
    session = editSet(session, exercises, 0, 1, { load: '45' }, shown(session, 0))
    expect(shown(session, 0).map((set) => set.load)).toEqual(['45', '40', '45'])
  })

  it('adds a set beyond the plan that repeats the one before', () => {
    let session = addSet(startSession(1, '2026-11-30', T0), 1)
    expect(progress(session, exercises)).toEqual({ done: 0, total: 6 })
    expect(shown(session, 1)).toEqual([
      { reps: '12', load: '' },
      { reps: '12', load: '' },
      { reps: '12', load: '' },
    ])
    session = tickSet(session, exercises, 1, 3, T0, shown(session, 1))
    expect(doneSets(session, exercises, defaults)).toEqual([
      { exercise: 'Remo', sets: shown(session, 1) },
    ])
  })

  it('opens a workout saved before sets had numbers, with its sets ticked', () => {
    const storage = memory()
    // The shape kept on devices before this change: no entries, no extra sets.
    const before = {
      routineId: 1,
      day: '2026-11-30',
      startedAt: T0,
      endedAt: null,
      current: 1,
      done: [3, 1],
      restEndsAt: null,
    }
    storage.setItem('enver:entreno:7:1', JSON.stringify(before))
    const session = loadSession(storage, 7, 1, T0)
    expect(session).toEqual({ ...before, entries: [], extra: [] })
    if (!session) return
    expect(progress(session, exercises)).toEqual({ done: 4, total: 5 })
    expect(doneSets(session, exercises, defaults)).toEqual([
      { exercise: 'Press', sets: defaults[0] },
      { exercise: 'Remo', sets: [{ reps: '12', load: '' }] },
    ])
  })

  it('keeps the numbers through the device', () => {
    const storage = memory()
    let session = startSession(1, '2026-11-30', T0)
    session = editSet(session, exercises, 0, 1, { reps: '', load: '' }, shown(session, 0))
    session = tickSet(session, exercises, 0, 1, T0, shown(session, 0))
    saveSession(storage, 7, session)
    const kept = loadSession(storage, 7, 1, T0)
    expect(kept).toEqual(session)
    expect(kept && doneSets(kept, exercises, defaults)).toEqual([
      { exercise: 'Press', sets: [{ reps: '', load: '' }] },
    ])
  })

  it('refuses numbers kept in a shape it does not know', () => {
    const storage = memory()
    const bad = { ...startSession(1, '2026-11-30', T0), entries: [[{ reps: 10 }]] }
    storage.setItem('enver:entreno:7:1', JSON.stringify(bad))
    expect(loadSession(storage, 7, 1, T0)).toBeNull()
  })
})

describe('the sets saved', () => {
  const press = (...sets: [string, string][]) => [
    { exercise: 'Press', sets: sets.map(([reps, load]) => ({ reps, load })) },
  ]

  it('reads a load left ending in a separator, and a lone separator as nothing', () => {
    expect(loggedSets(press(['8', '22,'], ['8', ','], ['8', '22.5']))).toEqual([
      { exercise: 'Press', reps: 8, load_kg: 22 },
      { exercise: 'Press', reps: 8, load_kg: null },
      { exercise: 'Press', reps: 8, load_kg: 22.5 },
    ])
  })

  it('saves a zero typed by hand as nothing', () => {
    expect(loggedSets(press(['0', '0'], ['0', '0,0']))).toEqual([
      { exercise: 'Press', reps: null, load_kg: null },
      { exercise: 'Press', reps: null, load_kg: null },
    ])
  })

  it('never sends what the API would refuse', () => {
    expect(loggedSets(press(['9999', '99999']))).toEqual([
      { exercise: 'Press', reps: 1000, load_kg: 9999.99 },
    ])
    const many = [{ exercise: 'Press', sets: Array(400).fill({ reps: '1', load: '' }) }]
    expect(loggedSets(many)).toHaveLength(300)
  })

  it('adds up the kilos moved by the sets that have reps and load', () => {
    expect(movedKg([])).toBe(0)
    expect(
      movedKg([
        { exercise: 'Press', reps: 10, load_kg: 40 },
        { exercise: 'Press', reps: 8, load_kg: 42.5 },
        { exercise: 'Plancha', reps: null, load_kg: null },
        { exercise: 'Remo', reps: 12, load_kg: null },
      ]),
    ).toBe(740)
  })
})

describe('the details of the summary', () => {
  it('are kept on the device with the rest of the workout', () => {
    const storage = memory()
    const session = withDetails(withDetails(startSession(1, '2026-11-30', T0), { effort: 7 }), {
      notes: 'Bien',
      status: 'adapted',
    })
    saveSession(storage, 1, session)
    expect(loadSession(storage, 1, 1, T0)?.details).toEqual({
      effort: 7,
      notes: 'Bien',
      status: 'adapted',
    })
  })

  it('leave an older session without them readable, and refuse ones that are not', () => {
    const storage = memory()
    const { details: _, ...old } = withDetails(startSession(1, '2026-11-30', T0), { effort: 7 })
    storage.setItem('enver:entreno:1:1', JSON.stringify(old))
    expect(loadSession(storage, 1, 1, T0)?.details).toBeUndefined()
    storage.setItem('enver:entreno:1:1', JSON.stringify({ ...old, details: { effort: 'mucho' } }))
    expect(loadSession(storage, 1, 1, T0)).toBeNull()
  })
})

describe('a workout of seconds', () => {
  it('is under a minute until a minute has passed', () => {
    const started = startSession(1, '2026-11-30', T0)
    expect(underAMinute(finish(started, T0 + 59_000))).toBe(true)
    expect(underAMinute(finish(started, T0 + 60_000))).toBe(false)
  })
})

describe('a save already sent', () => {
  it('is remembered on the device, and an older session reads as never sent', () => {
    const storage = memory()
    const session = startSession(1, '2026-11-30', T0)
    saveSession(storage, 1, { ...session, saveTried: true })
    expect(loadSession(storage, 1, 1, T0)?.saveTried).toBe(true)
    saveSession(storage, 1, session)
    expect(loadSession(storage, 1, 1, T0)?.saveTried).toBeUndefined()
    storage.setItem('enver:entreno:1:1', JSON.stringify({ ...session, saveTried: 'sí' }))
    expect(loadSession(storage, 1, 1, T0)).toBeNull()
  })
})

describe('the key of a save', () => {
  it('is made when the workout starts, different each time, and kept on the device', () => {
    const storage = memory()
    const session = startSession(1, '2026-11-30', T0)
    expect(session.saveKey).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    )
    expect(startSession(1, '2026-11-30', T0).saveKey).not.toBe(session.saveKey)
    saveSession(storage, 1, session)
    expect(loadSession(storage, 1, 1, T0)?.saveKey).toBe(session.saveKey)
  })

  it('is a valid UUID where the browser has no randomUUID (not a secure context)', () => {
    const real = globalThis.crypto
    vi.stubGlobal('crypto', { getRandomValues: real.getRandomValues.bind(real) })
    try {
      const keys = [newSaveKey(), newSaveKey()]
      for (const key of keys) {
        expect(key).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
      }
      expect(keys[1]).not.toBe(keys[0])
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('is missing in a session kept before it existed, which still reads', () => {
    const storage = memory()
    const { saveKey: _, ...older } = startSession(1, '2026-11-30', T0)
    storage.setItem('enver:entreno:1:1', JSON.stringify(older))
    const loaded = loadSession(storage, 1, 1, T0)
    expect(loaded).not.toBeNull()
    expect(loaded?.saveKey).toBeUndefined()
    storage.setItem('enver:entreno:1:1', JSON.stringify({ ...older, saveKey: 7 }))
    expect(loadSession(storage, 1, 1, T0)).toBeNull()
  })
})

describe('where each exercise stands', () => {
  const exercises = [exercise({ sets: 2 }), exercise({ sets: 3 }), exercise({ sets: 1 })]

  it('is done with every set ticked, started with some, pending with none', () => {
    let session = startSession(1, '2026-11-30', 0)
    session = tickSet(session, exercises, 0, 2, 0)
    session = tickSet(session, exercises, 1, 1, 0)
    expect(exercises.map((_, index) => exerciseState(session, exercises, index))).toEqual([
      'done',
      'started',
      'pending',
    ])
    expect(exercisesDone(session, exercises)).toBe(1)
    // A set added beyond the plan has to be ticked too.
    session = addSet(session, 0)
    expect(exerciseState(session, exercises, 0)).toBe('started')
  })

  it('counts the time since the start, and stops at the end', () => {
    const session = startSession(1, '2026-11-30', 1_000)
    expect(elapsed(session, 1_000 + 65_400)).toBe(65)
    expect(elapsed(finish(session, 11_000), 99_000)).toBe(10)
  })
})
