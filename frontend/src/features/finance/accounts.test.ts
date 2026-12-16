import { describe, expect, it } from 'vitest'

import type { Account } from '../../api/client'
import {
  accountValue,
  gainInWords,
  gainOf,
  groupAccounts,
  holdingsIn,
  investedAccounts,
  importAccounts,
  importedUntil,
  lastImported,
  worthInWords,
} from './accounts'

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

describe('the account a file is imported into', () => {
  it('offers the accounts in use and proposes the one imported last', () => {
    const accounts = [
      account(1, 'cash', { imported_until: '2026-10-31' }),
      account(2, 'cash', { imported_until: '2026-11-20' }),
      account(3, 'cash', { imported_until: '2026-11-30', archived: true }),
      account(4, 'investment'),
    ]
    expect(importAccounts(accounts).map((each) => each.id)).toEqual([1, 2, 4])
    expect(lastImported(accounts)?.id).toBe(2)
  })

  it('proposes none when nothing was imported yet', () => {
    expect(lastImported([account(1, 'cash'), account(2, 'cash', { imported_until: null })])).toBe(
      null,
    )
  })

  it('says up to which day an account was imported, with the year when it is another', () => {
    const imported = account(1, 'cash', { imported_until: '2026-11-30' })
    expect(importedUntil(imported, '2026-12-16')).toBe('Importada hasta el 30 nov')
    expect(importedUntil(imported, '2027-01-02')).toBe('Importada hasta el 30 nov 2026')
    expect(importedUntil(account(2, 'cash'))).toBe(null)
  })
})

describe('what was put into an investment against what it is worth', () => {
  const words = (extra: Partial<Account>, kind: Account['kind'] = 'investment') => {
    const gain = gainOf(account(1, kind, extra))
    return gain && plain(gainInWords(gain, 'EUR'))
  }

  it('says the gain and the loss, with the percentage over what was put in', () => {
    expect(words({ value_cents: 2000000, contributed_cents: 1600000 })).toBe(
      'Aportado 16.000 € · +4.000 € (+25 %)',
    )
    expect(words({ value_cents: 450000, contributed_cents: 500000 }, 'pension')).toBe(
      'Aportado 5.000 € · −500 € (−10 %)',
    )
  })

  it('gives no percentage when more was taken out than put in', () => {
    expect(words({ value_cents: 100000, contributed_cents: -20000 })).toBe(
      'Aportado -200 € · +1.200 €',
    )
    expect(words({ value_cents: 100000, contributed_cents: 0 })).toBe('Aportado 0 € · +1.000 €')
  })

  it('says nothing while something is unknown or the account is not an investment', () => {
    expect(words({ contributed_cents: null })).toBeNull()
    expect(words({ contributed_cents: undefined })).toBeNull()
    expect(words({ value_cents: null, contributed_cents: 1000 })).toBeNull()
    expect(words({ contributed_cents: 1000 }, 'cash')).toBeNull()
    expect(words({ contributed_cents: 1000 }, 'debt')).toBeNull()
  })

  it('offers the invested accounts in use to link a movement to', () => {
    const accounts = [
      account(1, 'cash'),
      account(2, 'investment'),
      account(3, 'pension'),
      account(4, 'crypto'),
      account(5, 'investment', { archived: true }),
      account(6, 'property'),
    ]
    expect(investedAccounts(accounts).map((each) => each.id)).toEqual([2, 3, 4])
  })
})

describe('what the net worth is held in', () => {
  const point = (cash_cents: number, investment_cents: number, pension_cents: number) => ({
    day: '2026-11-01',
    value_cents: cash_cents + investment_cents + pension_cents,
    cash_cents,
    investment_cents,
    pension_cents,
  })

  it('keeps the parts that ever held something, bottom to top', () => {
    const history = [point(100, 0, 0), point(0, 0, 300)]
    expect(holdingsIn(history).map((holding) => holding.label)).toEqual(['Efectivo', 'Pensiones'])
    expect(holdingsIn([point(0, 0, 0)])).toEqual([])
  })
})
