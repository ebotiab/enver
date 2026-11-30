import { describe, expect, it } from 'vitest'

import type { Account } from '../../api/client'
import { accountValue, groupAccounts, worthInWords } from './accounts'

// Intl separates the amount from the symbol with a no-break space.
const plain = (text: string) => text.replace(/ /g, ' ')

function account(id: number, kind: Account['kind'], extra: Partial<Account> = {}): Account {
  return {
    id,
    name: `Cuenta ${id}`,
    institution: '',
    kind,
    archived: false,
    value_cents: 100000,
    value_day: '2026-11-01',
    approximate: false,
    ...extra,
  }
}

describe('the accounts of the net worth', () => {
  it('groups them by kind, what you have first and what you owe last', () => {
    const { groups } = groupAccounts([
      account(1, 'debt'),
      account(2, 'investment'),
      account(3, 'cash'),
      account(4, 'investment'),
    ])
    expect(groups.map((group) => [group.label, group.accounts.map((item) => item.id)])).toEqual([
      ['Cuentas y efectivo', [3]],
      ['Inversiones', [2, 4]],
      ['Deudas', [1]],
    ])
  })

  it('adds up each group, counting an account without a value as nothing', () => {
    const { groups } = groupAccounts([
      account(1, 'cash', { value_cents: 240000 }),
      account(2, 'cash', { value_cents: null, value_day: null }),
      account(3, 'cash', { value_cents: 8550 }),
    ])
    expect(groups.map((group) => group.total_cents)).toEqual([248550])
  })

  it('keeps the archived ones apart and out of the totals', () => {
    const { groups, archived } = groupAccounts([
      account(1, 'cash'),
      account(2, 'cash', { archived: true }),
      account(3, 'crypto', { archived: true }),
    ])
    expect(groups.map((group) => [group.kind, group.total_cents])).toEqual([['cash', 100000]])
    expect(archived.map((item) => item.id)).toEqual([2, 3])
  })

  it('writes a value in whole euros and says when it is approximate or missing', () => {
    expect(plain(accountValue(account(1, 'cash', { value_cents: 1240000 }), 'EUR'))).toBe(
      '12.400 €',
    )
    expect(
      plain(
        accountValue(account(1, 'property', { value_cents: 18000000, approximate: true }), 'EUR'),
      ),
    ).toBe('aprox. 180.000 €')
    expect(accountValue(account(1, 'cash', { value_cents: null }), 'EUR')).toBe('Sin valorar')
  })

  it('says in words what you have and what you owe', () => {
    expect(plain(worthInWords(3240000, 472000, 'EUR'))).toBe('Tienes 32.400 € y debes 4.720 €')
    expect(plain(worthInWords(3240000, 0, 'EUR'))).toBe('Tienes 32.400 € y no debes nada')
  })
})
