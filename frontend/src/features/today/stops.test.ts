import { describe, expect, it } from 'vitest'

import type { Event, Meal } from '../../api/client'
import { dayStops, stopsBehind } from './stops'

function event(id: number, title: string, start: string | null, end: string | null = null): Event {
  return {
    id,
    title,
    starts_on: '2026-11-30',
    ends_on: null,
    start_time: start,
    end_time: end,
    location: '',
    notes: '',
  }
}

function meal(id: number, slot: Meal['slot'], title: string, extra: Partial<Meal> = {}): Meal {
  return {
    id,
    day: '2026-11-30',
    slot,
    recipe_id: null,
    recipe_name: null,
    title,
    servings: 1,
    note: '',
    prepared: false,
    ...extra,
  }
}

describe('the day line', () => {
  const stops = dayStops(
    [
      event(1, 'Fisio', '18:30:00', '19:15:00'),
      event(2, 'Cumpleaños', null),
      event(3, 'Comida de equipo', '14:00:00'),
    ],
    [meal(1, 'dinner', 'Tortilla'), meal(2, 'lunch', 'Lentejas'), meal(3, 'breakfast', 'Avena')],
  )

  it('puts events and meals in the order they happen, all-day first', () => {
    expect(stops.map((stop) => stop.title)).toEqual([
      'Cumpleaños',
      'Avena',
      'Comida de equipo',
      'Lentejas',
      'Fisio',
      'Tortilla',
    ])
  })

  it('labels events with their time and meals with their name', () => {
    expect(stops.map((stop) => stop.label)).toEqual([
      'Todo el día',
      'Desayuno',
      '14:00',
      'Comida',
      '18:30',
      'Cena',
    ])
  })

  it('names a meal after its recipe and says what matters about it', () => {
    const [stop] = dayStops(
      [],
      [meal(1, 'lunch', '', { recipe_name: 'Lentejas', servings: 2, prepared: true })],
    )
    expect(stop).toMatchObject({ title: 'Lentejas', detail: '2 raciones, ya preparado' })
  })

  it('counts a stop as behind once it has ended', () => {
    expect(stopsBehind(stops, '07:00')).toBe(0)
    expect(stopsBehind(stops, '14:30')).toBe(3)
    // The physio session started at 18:30 and ends at 19:15: at 19:00 it is still going.
    expect(stopsBehind(stops, '19:00')).toBe(3)
    expect(stopsBehind(stops, '23:00')).toBe(5)
  })
})
