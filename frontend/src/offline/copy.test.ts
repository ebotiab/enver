import { describe, expect, test } from 'vitest'

import { ENTRY_MS, kept, SESSION_MS, toKeep, trusted, usable, type Copy, type Entry } from './copy'

const NOW = Date.parse('2026-11-30T10:00:00Z')
const HOUR = 60 * 60 * 1000
const ada = { id: 1, email: 'ada@example.com', is_admin: false }
const bob = { id: 2, email: 'bob@example.com', is_admin: false }

const entry = (path: string, fields: Partial<Entry> = {}): Entry => ({
  key: ['get', path, {}],
  data: [],
  updatedAt: NOW - HOUR,
  ...fields,
})

describe('kept', () => {
  test('keeps what the screens show', () => {
    for (const path of [
      '/api/today',
      '/api/shopping/{week}',
      '/api/profile',
      '/api/transactions',
    ]) {
      expect(kept(['get', path, {}])).toBe(true)
    }
  })

  test('never keeps what only the settings read', () => {
    for (const path of [
      '/api/notes',
      '/api/notes/{slug}',
      '/api/backups',
      '/api/profile/portion',
      '/api/pantry/use',
    ]) {
      expect(kept(['get', path, {}])).toBe(false)
    }
  })

  test('keeps nothing that is not the answer to a read', () => {
    expect(kept(['post', '/api/tasks'])).toBe(false)
    expect(kept(['profile'])).toBe(false)
  })
})

describe('toKeep', () => {
  test('drops what has no data, what is not kept and what is older than a month', () => {
    const today = entry('/api/today')
    expect(
      toKeep(
        [
          today,
          entry('/api/tasks', { data: undefined }),
          entry('/api/notes'),
          entry('/api/meals', { updatedAt: NOW - ENTRY_MS }),
        ],
        NOW,
      ),
    ).toEqual([today])
  })

  test('keeps data whose last refresh failed: it is still the last seen', () => {
    const old = entry('/api/shopping/{week}', { updatedAt: NOW - 6 * 24 * HOUR })
    expect(toKeep([old], NOW)).toEqual([old])
  })
})

describe('trusted', () => {
  test('for a week after the server confirmed the session', () => {
    expect(trusted({ user: ada, checkedAt: NOW - SESSION_MS + HOUR }, NOW)).toBe(true)
    expect(trusted({ user: ada, checkedAt: NOW - SESSION_MS }, NOW)).toBe(false)
  })

  test('nobody when nobody was signed in', () => {
    expect(trusted(undefined, NOW)).toBe(false)
  })
})

describe('usable', () => {
  const copy: Copy = { userId: ada.id, schema: 'abc', entries: [entry('/api/today')] }

  test('gives the account its own copy', () => {
    expect(usable(copy, ada, 'abc', NOW)).toEqual(copy.entries)
  })

  test('gives nothing of another account', () => {
    expect(usable(copy, bob, 'abc', NOW)).toEqual([])
  })

  test('gives nothing after the API changed shape', () => {
    expect(usable(copy, ada, 'def', NOW)).toEqual([])
  })

  test('gives nothing when there is no copy', () => {
    expect(usable(undefined, ada, 'abc', NOW)).toEqual([])
  })
})
