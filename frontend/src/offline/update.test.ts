import { describe, expect, it } from 'vitest'

import { type Moment, shouldReload } from './update'

const ready: Moment = {
  replaced: true,
  busy: false,
  online: true,
  build: 'b1',
  reloadedFrom: null,
}

describe('shouldReload', () => {
  it('reloads a page whose worker was replaced, when nothing is lost', () => {
    expect(shouldReload(ready)).toBe(true)
  })

  it('waits while there is no new worker, a form is open or there is no connection', () => {
    expect(shouldReload({ ...ready, replaced: false })).toBe(false)
    expect(shouldReload({ ...ready, busy: true })).toBe(false)
    expect(shouldReload({ ...ready, online: false })).toBe(false)
  })

  it('reloads at most once from the same version', () => {
    expect(shouldReload({ ...ready, reloadedFrom: 'b1' })).toBe(false)
    expect(shouldReload({ ...ready, reloadedFrom: 'b0' })).toBe(true)
  })
})
