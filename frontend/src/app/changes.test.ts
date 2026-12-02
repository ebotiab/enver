import { expect, test } from 'vitest'

import type { AssistantChange } from '../api/client'
import { changeLine } from './changes'

const TODAY = '2026-11-30'

function change(fields: Partial<AssistantChange> & Pick<AssistantChange, 'kind'>): AssistantChange {
  return {
    title: '',
    day: null,
    time: null,
    amount_cents: null,
    slot: null,
    minutes: null,
    weight_kg: null,
    ...fields,
  }
}

function line(fields: Partial<AssistantChange> & Pick<AssistantChange, 'kind'>) {
  return changeLine(change(fields), 'EUR', TODAY)
}

test('an expense says what, how much and when, in its area', () => {
  expect(line({ kind: 'expense', title: 'Frutería', day: TODAY, amount_cents: 1250 })).toEqual({
    area: 'money',
    kind: 'Gasto',
    text: 'Frutería · 12,50 € · Hoy',
  })
})

test('a task says its day, or that it has none', () => {
  expect(line({ kind: 'task', title: 'Renovar el abono', day: '2026-12-01' }).text).toBe(
    'Renovar el abono · Mañana',
  )
  expect(line({ kind: 'task', title: 'Renovar el abono' }).text).toBe(
    'Renovar el abono · Sin fecha',
  )
})

test('an appointment says its day and, if it has one, its time', () => {
  const fisio = { kind: 'event' as const, title: 'Fisio', day: '2026-12-03' }
  expect(line({ ...fisio, time: '18:30:00' })).toEqual({
    area: 'agenda',
    kind: 'Cita',
    text: 'Fisio · jue 3 dic · 18:30',
  })
  expect(line(fisio).text).toBe('Fisio · jue 3 dic')
})

test('a meal is called by its slot', () => {
  expect(line({ kind: 'meal', title: 'Tortilla', day: TODAY, slot: 'dinner' })).toEqual({
    area: 'meals',
    kind: 'Cena',
    text: 'Tortilla · Hoy',
  })
  expect(line({ kind: 'meal', title: 'Lentejas', day: TODAY, slot: 'lunch' }).kind).toBe('Comida')
})

test('a workout says how long, when it was said', () => {
  expect(line({ kind: 'workout', title: 'Tren superior', day: '2026-11-29', minutes: 45 })).toEqual(
    { area: 'training', kind: 'Entreno', text: 'Tren superior · Ayer · 45 min' },
  )
  expect(line({ kind: 'workout', title: 'Paseo', day: TODAY }).text).toBe('Paseo · Hoy')
})

test('a weight has no name: it says the kilos', () => {
  expect(line({ kind: 'weight', day: TODAY, weight_kg: 72.8 })).toEqual({
    area: 'training',
    kind: 'Peso',
    text: '72,8 kg · Hoy',
  })
})
