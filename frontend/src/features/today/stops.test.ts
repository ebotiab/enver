import { describe, expect, it } from 'vitest'

import type { Event, Meal } from '../../api/client'
import { dayStops, routineOn, stopsBehind } from './stops'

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

  it('puts now after the stops that have ended, counting places on the line', () => {
    expect(stopsBehind(stops, '07:00')).toBe(0)
    // The birthday is all day: it sits before now without being over, so now goes after lunch.
    expect(stopsBehind(stops, '14:30')).toBe(4)
    // The physio session started at 18:30 and ends at 19:15: at 19:00 it is still going.
    expect(stopsBehind(stops, '19:00')).toBe(4)
    expect(stopsBehind(stops, '23:00')).toBe(6)
  })

  it('keeps now before an appointment still going, even if a meal inside it is over', () => {
    const line = dayStops(
      [event(1, 'Cita', '14:00:00', '16:00:00')],
      [meal(1, 'lunch', 'Lentejas')],
    )
    expect(line.map((stop) => stop.title)).toEqual(['Cita', 'Lentejas'])
    expect(stopsBehind(line, '15:00')).toBe(0)
    expect(stopsBehind(line, '16:30')).toBe(2)
  })

  it('lets an all-day event stay before now without holding it back', () => {
    const line = dayStops([event(1, 'Vacaciones', null)], [meal(1, 'breakfast', 'Avena')])
    expect(line.map((stop) => stop.title)).toEqual(['Vacaciones', 'Avena'])
    expect(stopsBehind(line, '07:00')).toBe(0)
    expect(stopsBehind(line, '10:00')).toBe(2)
  })
})

describe('the day line with the routine of a working day', () => {
  const routine = {
    wake_up: '07:00:00',
    breakfast: '07:30:00',
    lunch: '15:00:00',
    snack: null,
    dinner: null,
    bed: '23:30:00',
  }

  it('places the meals at their hour and says which meal each is', () => {
    const stops = dayStops(
      [event(3, 'Comida de equipo', '14:00:00')],
      [meal(1, 'lunch', 'Lentejas'), meal(2, 'breakfast', 'Avena'), meal(3, 'dinner', 'Tortilla')],
      routine,
    )
    expect(stops.map((stop) => [stop.label, stop.title, stop.detail])).toEqual([
      ['07:30', 'Avena', 'Desayuno'],
      ['14:00', 'Comida de equipo', ''],
      ['15:00', 'Lentejas', 'Comida'],
      // A meal without an hour in the routine keeps its rough place and its name.
      ['Cena', 'Tortilla', ''],
    ])
  })

  it('only counts on working days', () => {
    expect(routineOn('2026-11-30', routine)).toBe(routine) // Monday
    expect(routineOn('2026-12-04', routine)).toBe(routine) // Friday
    expect(routineOn('2026-12-05', routine)).toBeNull() // Saturday
    expect(routineOn('2026-12-06', routine)).toBeNull() // Sunday
    expect(routineOn('2026-11-30', undefined)).toBeNull()
  })
})
