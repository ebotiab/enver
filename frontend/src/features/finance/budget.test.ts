import { describe, expect, it } from 'vitest'

import type { Category } from '../../api/client'
import { budgetTotal, nextPosition } from './budget'

function category(id: number, extra: Partial<Category> = {}): Category {
  return {
    id,
    name: `Categoría ${id}`,
    monthly_budget_cents: null,
    position: id,
    archived: false,
    kind: 'expense',
    ...extra,
  }
}

describe('the budget', () => {
  it('adds up the budgets of the categories in use', () => {
    const total = budgetTotal([
      category(1, { monthly_budget_cents: 30000 }),
      category(2),
      category(3, { monthly_budget_cents: 8050 }),
      category(4, { monthly_budget_cents: 50000, archived: true }),
    ])
    expect(total).toBe(38050)
  })

  it('puts a new category after every existing one', () => {
    expect(nextPosition([])).toBe(0)
    expect(nextPosition([category(1, { position: 0 }), category(2, { position: 7 })])).toBe(8)
    expect(nextPosition([category(1, { position: 10_000 })])).toBe(10_000)
  })
})
