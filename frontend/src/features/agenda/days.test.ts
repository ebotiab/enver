import { describe, expect, it } from 'vitest'

import { dayLabel, eventKey, eventsByDay, isOn } from './days'

const trip = { id: 1, starts_on: '2026-12-05', ends_on: '2026-12-06' }
const physio = { id: 2, starts_on: '2026-12-01', ends_on: null }

describe('days of the agenda', () => {
  it('puts an event of several days on each of them', () => {
    expect(isOn(trip, '2026-12-04')).toBe(false)
    expect(isOn(trip, '2026-12-05')).toBe(true)
    expect(isOn(trip, '2026-12-06')).toBe(true)
    expect(isOn(trip, '2026-12-07')).toBe(false)
    expect(isOn(physio, '2026-12-01')).toBe(true)
  })

  it('groups the events by day and leaves out the free days', () => {
    const days = ['2026-12-01', '2026-12-02', '2026-12-05', '2026-12-06']
    const byDay = eventsByDay([physio, trip], days)
    expect([...byDay.keys()]).toEqual(['2026-12-01', '2026-12-05', '2026-12-06'])
    expect(byDay.get('2026-12-06')).toEqual([trip])
  })

  it('says the day and how many events it has', () => {
    expect(dayLabel('2026-12-01', 0)).toBe('Martes, 1 de diciembre')
    expect(dayLabel('2026-12-01', 1)).toBe('Martes, 1 de diciembre: 1 cita')
    expect(dayLabel('2026-12-05', 2)).toBe('Sábado, 5 de diciembre: 2 citas')
  })

  it('tells apart the occurrences of a repeating event', () => {
    expect(eventKey({ id: 4, occurs_on: null })).toBe('4')
    expect(eventKey({ id: 4, occurs_on: '2026-12-01' })).toBe('4:2026-12-01')
    expect(eventKey({ id: 4, occurs_on: '2026-12-08' })).not.toBe(
      eventKey({ id: 4, occurs_on: '2026-12-01' }),
    )
  })

  it('tells apart the events of external calendars, which have no id', () => {
    const external = (calendar_id: number, uid: string) => ({
      id: null,
      external: { calendar_id, uid },
    })
    expect(eventKey(external(1, 'a/2026-12-01'))).not.toBe(eventKey(external(1, 'a/2026-12-08')))
    expect(eventKey(external(1, 'a/2026-12-01'))).not.toBe(eventKey(external(2, 'a/2026-12-01')))
  })
})
