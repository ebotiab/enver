import { describe, expect, it } from 'vitest'

import { isOwn, unavailableNotice } from './calendars'

describe('isOwn', () => {
  it('tells one’s own events from those of an external calendar', () => {
    expect(isOwn({ id: 3, external: null })).toBe(true)
    expect(isOwn({ id: 3 })).toBe(true)
    expect(isOwn({ id: null, external: { calendar_id: 1, calendar_name: 'Trabajo' } })).toBe(false)
  })
})

describe('unavailableNotice', () => {
  it('says nothing when every calendar can be read', () => {
    expect(unavailableNotice([])).toBeNull()
  })

  it('names the calendars that cannot be read', () => {
    expect(unavailableNotice([{ name: 'Trabajo' }])).toBe(
      'No se ha podido leer el calendario «Trabajo»: sus citas no aparecen. Se volverá a intentar en un rato.',
    )
    expect(unavailableNotice([{ name: 'A' }, { name: 'B' }, { name: 'C' }])).toBe(
      'No se han podido leer los calendarios «A», «B» y «C»: sus citas no aparecen. Se volverá a intentar en un rato.',
    )
  })
})
