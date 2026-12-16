import { describe, expect, it, test } from 'vitest'

import type { Category, Transaction } from '../../api/client'
import {
  budgetStanding,
  categoryRows,
  formatBudget,
  formatShare,
  monthBalance,
  monthFromParam,
  movementAmount,
  movementDetail,
  movementEffect,
  incomeDetail,
  movementsByDay,
  plannedAmount,
  plannedDetail,
  sharesLabel,
  spendingShares,
} from './month'

// Intl separates the amount from the symbol with a no-break space.
const plain = (text: string) => text.replace(/ /g, ' ')

function movement(id: number, day: string, extra: Partial<Transaction> = {}): Transaction {
  return {
    id,
    day,
    description: `Movimiento ${id}`,
    amount_cents: 1250,
    kind: 'expense',
    category_id: null,
    account: '',
    source: 'manual',
    split_count: null,
    paid_by_me: true,
    settled: false,
    own_cents: extra.amount_cents ?? 1250,
    ...extra,
  }
}

const food: Category = {
  id: 1,
  name: 'Alimentación',
  monthly_budget_cents: 30000,
  position: 0,
  archived: false,
  kind: 'expense',
}

describe('the month in the URL', () => {
  it('is the current month unless the URL names another', () => {
    expect(monthFromParam(null, '2026-11')).toBe('2026-11')
    expect(monthFromParam('2026-10', '2026-11')).toBe('2026-10')
    expect(monthFromParam('2026-13', '2026-11')).toBe('2026-11')
    expect(monthFromParam('octubre', '2026-11')).toBe('2026-11')
  })
})

describe('spending against a budget', () => {
  it('writes a round budget without cents', () => {
    expect(plain(formatBudget(120000, 'EUR'))).toBe('1.200 €')
    expect(plain(formatBudget(120050, 'EUR'))).toBe('1.200,50 €')
  })

  it('says what is left while within the budget', () => {
    expect(plain(budgetStanding(84230, 120000, 'EUR'))).toBe('Quedan 357,70 € de 1.200 € previstos')
    expect(plain(budgetStanding(30000, 30000, 'EUR'))).toBe('Justo los 300 € previstos')
  })

  it('says by how much it is over', () => {
    expect(plain(budgetStanding(36200, 30000, 'EUR'))).toBe('62,00 € de más sobre 300 € previstos')
  })

  it('keeps the categories with spending or with a budget', () => {
    const rows = categoryRows([
      { category_id: 1, name: 'Alimentación', spent_cents: 36200, budget_cents: 30000 },
      { category_id: 2, name: 'Ocio', spent_cents: 0, budget_cents: 8000 },
      { category_id: 3, name: 'Regalos', spent_cents: 0, budget_cents: null },
      { category_id: null, name: 'Sin categoría', spent_cents: 900, budget_cents: null },
    ])
    expect(rows.map((row) => row.name)).toEqual(['Alimentación', 'Ocio', 'Sin categoría'])
  })
})

describe('the movements of a month', () => {
  it('groups them by day, newest day first, keeping the order within a day', () => {
    const days = movementsByDay([
      movement(4, '2026-11-30'),
      movement(1, '2026-11-12'),
      movement(3, '2026-11-30'),
      movement(2, '2026-11-28'),
    ])
    expect(days.map((group) => [group.day, group.movements.map((item) => item.id)])).toEqual([
      ['2026-11-30', [4, 3]],
      ['2026-11-28', [2]],
      ['2026-11-12', [1]],
    ])
  })

  it('counts only expenses as spending', () => {
    expect(movementEffect('expense')).toBe('spent')
    expect(movementEffect('income')).toBe('received')
    expect(movementEffect('refund')).toBe('received')
    expect(movementEffect('investment')).toBe('moved')
    expect(movementEffect('withdrawal')).toBe('moved')
    expect(movementEffect('transfer')).toBe('moved')
  })

  it('names an expense by its category and anything else by its kind', () => {
    const categories = [food]
    expect(movementDetail(movement(1, '2026-11-30', { category_id: 1 }), categories)).toBe(
      'Alimentación',
    )
    expect(movementDetail(movement(2, '2026-11-30'), categories)).toBe('Sin categoría')
    expect(movementDetail(movement(3, '2026-11-30', { kind: 'income' }), categories)).toBe(
      'Ingreso',
    )
    expect(movementDetail(movement(4, '2026-11-30', { kind: 'transfer' }), categories)).toBe(
      'Traspaso',
    )
    expect(
      movementDetail(movement(5, '2026-11-30', { kind: 'refund', category_id: 1 }), categories),
    ).toBe('Devolución, Alimentación')
  })

  it('puts a plus before what comes in', () => {
    expect(plain(movementAmount(movement(1, '2026-11-30'), 'EUR'))).toBe('12,50 €')
    expect(plain(movementAmount(movement(2, '2026-11-30', { kind: 'income' }), 'EUR'))).toBe(
      '+12,50 €',
    )
    expect(plain(movementAmount(movement(3, '2026-11-30', { kind: 'refund' }), 'EUR'))).toBe(
      '+12,50 €',
    )
    expect(plain(movementAmount(movement(4, '2026-11-30', { kind: 'investment' }), 'EUR'))).toBe(
      '12,50 €',
    )
  })
})

describe('plannedDetail', () => {
  const categories = [
    {
      id: 4,
      name: 'Suscripciones',
      monthly_budget_cents: null,
      position: 0,
      archived: false,
      kind: 'expense',
    },
  ] satisfies Category[]

  it('names the category, and says when it is yearly', () => {
    expect(plannedDetail({ category_id: 4, frequency: 'monthly' }, categories)).toBe(
      'Suscripciones',
    )
    expect(plannedDetail({ category_id: 4, frequency: 'yearly' }, categories)).toBe(
      'Suscripciones · anual',
    )
    expect(plannedDetail({ category_id: null, frequency: 'monthly' }, categories)).toBe(
      'Sin categoría',
    )
  })
})

describe('the month plan', () => {
  it('says an unknown amount as unknown, not as zero', () => {
    expect(plannedAmount(null, 'EUR')).toBe('Desconocido')
    expect(plain(plannedAmount(0, 'EUR'))).toBe('0,00 €')
    expect(plain(plannedAmount(-1250, 'EUR'))).toBe('-12,50 €')
  })

  it('says when planned income comes once a year', () => {
    expect(incomeDetail({ frequency: 'monthly' })).toBe('Ingreso')
    expect(incomeDetail({ frequency: 'yearly' })).toBe('Ingreso · anual')
  })
})

test('the month leaves what came in minus what was spent, and says which part', () => {
  expect(monthBalance(122671, 235000)).toEqual({ left_cents: 112329, rate: 48 })
})

test('spending more than came in leaves a negative balance and no saving rate', () => {
  expect(monthBalance(250000, 235000)).toEqual({ left_cents: -15000, rate: null })
  expect(monthBalance(235000, 235000)).toEqual({ left_cents: 0, rate: null })
  // Too little left to round to one percent: no "0 %".
  expect(monthBalance(234900, 235000)).toEqual({ left_cents: 100, rate: null })
})

test('without income there is no balance, never a made-up rate', () => {
  expect(monthBalance(41200, 0)).toBeNull()
})

test('shares out the spending, largest first, without what refunds cancelled', () => {
  const row = (category_id: number | null, name: string, spent_cents: number) => ({
    category_id,
    name,
    spent_cents,
    budget_cents: null,
  })
  const shares = spendingShares([
    row(1, 'Ocio', 2000),
    row(2, 'Vivienda', 85000),
    row(3, 'Compras', -500),
    row(4, 'Regalos', 0),
    row(null, 'Sin categoría', 13000),
  ])
  expect(shares.map((share) => [share.name, share.percent])).toEqual([
    ['Vivienda', 85],
    ['Sin categoría', 13],
    ['Ocio', 2],
  ])
  expect(sharesLabel(shares)).toBe('Reparto del gasto: Vivienda 85 %, Sin categoría 13 %, Ocio 2 %')
  expect(spendingShares([row(1, 'Ocio', 0)])).toEqual([])
})

test('a part too small to round to one percent says so', () => {
  expect(formatShare(0)).toBe('<1 %')
  expect(formatShare(12)).toBe('12 %')
})
