import { describe, expect, it } from 'vitest'

import { LONG_PATIENCE_MS, PATIENCE_MS, patienceFor } from './patience'

describe('patienceFor', () => {
  it('gives a reading or a save the usual limit', () => {
    expect(patienceFor('GET', '/api/today')).toBe(PATIENCE_MS)
    expect(patienceFor('GET', '/api/transactions')).toBe(PATIENCE_MS)
    expect(patienceFor('GET', '/api/backups')).toBe(PATIENCE_MS)
  })

  it('gives the long ones more', () => {
    for (const path of [
      '/api/assistant',
      '/api/assistant/voice',
      '/api/transactions/import',
      '/api/transactions/import/preview',
      '/api/import',
      '/api/export',
      '/api/backups/3/restore',
    ])
      expect([path, patienceFor('POST', path)]).toEqual([path, LONG_PATIENCE_MS])
  })

  it("leaves a guided workout's save to its own limit, and reads workouts as usual", () => {
    expect(patienceFor('POST', '/api/workouts')).toBe(LONG_PATIENCE_MS)
    expect(patienceFor('PUT', '/api/workouts/4')).toBe(LONG_PATIENCE_MS)
    expect(patienceFor('GET', '/api/workouts')).toBe(PATIENCE_MS)
  })
})
