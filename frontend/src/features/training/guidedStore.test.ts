import { describe, expect, it } from 'vitest'

import { startSession } from './guided'
import { loadSession, saveSession } from './guidedStore'

const T0 = 1_700_000_000_000

function memory(): Storage {
  const items = new Map<string, string>()
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
    clear: () => items.clear(),
    key: () => null,
    get length() {
      return items.size
    },
  }
}

describe('a rest started on the iPhone', () => {
  it('is remembered on the device, and an older session reads as not started there', () => {
    const storage = memory()
    const session = { ...startSession(1, '2026-12-04', T0), restEndsAt: T0 + 30_000 }
    saveSession(storage, 1, { ...session, restOnPhone: true })
    expect(loadSession(storage, 1, 1, T0)?.restOnPhone).toBe(true)
    saveSession(storage, 1, session)
    expect(loadSession(storage, 1, 1, T0)).toEqual(session)
    storage.setItem('enver:entreno:1:1', JSON.stringify({ ...session, restOnPhone: 'sí' }))
    expect(loadSession(storage, 1, 1, T0)).toBeNull()
  })
})

describe('a set by time counting', () => {
  it('is remembered on the device, and an older session reads without one', () => {
    const storage = memory()
    const session = startSession(1, '2026-12-04', T0)
    const counting = { index: 1, number: 2, endsAt: T0 + 30_000, seconds: 30 }
    saveSession(storage, 1, { ...session, counting })
    expect(loadSession(storage, 1, 1, T0)?.counting).toEqual(counting)
    // Saved by a version of the app before the field existed.
    storage.setItem('enver:entreno:1:1', JSON.stringify(session))
    expect(loadSession(storage, 1, 1, T0)).toEqual(session)
    expect(loadSession(storage, 1, 1, T0)?.counting).toBeUndefined()
    for (const wrong of [{ ...counting, endsAt: 'pronto' }, { index: 1 }, 30, null]) {
      storage.setItem('enver:entreno:1:1', JSON.stringify({ ...session, counting: wrong }))
      expect(loadSession(storage, 1, 1, T0)).toBeNull()
    }
  })
})
