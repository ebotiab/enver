import { describe, expect, it } from 'vitest'

import type { SavingsGoal } from '../../api/client'
import { goalPace, goalStanding } from './goals'

// Intl separates the amount from the symbol with a no-break space.
const plain = (text: string | null) => text?.replace(/ /g, ' ') ?? null

function goal(extra: Partial<SavingsGoal> = {}): SavingsGoal {
  return {
    id: 1,
    name: 'Viaje',
    target_cents: 500000,
    target_day: '2027-05-31',
    account_id: null,
    saved_cents: 80000,
    current_cents: 80000,
    remaining_cents: 420000,
    months_left: 7,
    monthly_cents: 60000,
    ...extra,
  }
}

describe('a savings goal in words', () => {
  it('says how much is left of how much', () => {
    expect(plain(goalStanding(goal(), 'EUR'))).toBe('Faltan 4.200 € de 5.000 €')
    expect(plain(goalStanding(goal({ remaining_cents: 1050 }), 'EUR'))).toBe(
      'Faltan 10,50 € de 5.000 €',
    )
    expect(plain(goalStanding(goal({ remaining_cents: 0 }), 'EUR'))).toBe('Conseguido: 5.000 €')
  })

  it('says what to put aside each month and until when', () => {
    expect(plain(goalPace(goal(), 'EUR'))).toBe('Aparta 600 € al mes hasta mayo de 2027')
    expect(plain(goalPace(goal({ months_left: 1, monthly_cents: 420000 }), 'EUR'))).toBe(
      'Aparta 4.200 € este mes',
    )
  })

  it('says when the day has passed, and nothing once it is reached', () => {
    expect(goalPace(goal({ months_left: null, monthly_cents: null }), 'EUR')).toBe(
      'La fecha ya pasó',
    )
    expect(goalPace(goal({ remaining_cents: 0, monthly_cents: null }), 'EUR')).toBeNull()
  })
})
