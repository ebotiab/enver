// The net worth, account by account: the kinds of account in the order they are listed, the
// groups with their subtotals and how a value is written.
import type { Account } from '../../api/client'
import { formatDayMonth } from '../../lib/dates'
import { formatMoney } from '../../lib/money'

export type AccountKind = Account['kind']

/** What you have first, what you owe last. `label` names the group, `one` a single account. */
export const ACCOUNT_KINDS: readonly { kind: AccountKind; label: string; one: string }[] = [
  { kind: 'cash', label: 'Cuentas y efectivo', one: 'Cuenta o efectivo' },
  { kind: 'investment', label: 'Inversiones', one: 'Inversión' },
  { kind: 'pension', label: 'Pensiones', one: 'Pensión' },
  { kind: 'crypto', label: 'Cripto', one: 'Cripto' },
  { kind: 'property', label: 'Inmuebles', one: 'Inmueble' },
  { kind: 'other', label: 'Otros', one: 'Otro' },
  { kind: 'debt', label: 'Deudas', one: 'Deuda' },
]

export type AccountGroup = {
  kind: AccountKind
  label: string
  accounts: Account[]
  /** The sum of the latest values; a debt group's total is what is owed, as a positive amount. */
  total_cents: number
}

/** The accounts that count, grouped by kind in display order; the archived ones apart. */
export function groupAccounts(accounts: readonly Account[]): {
  groups: AccountGroup[]
  archived: Account[]
} {
  const active = accounts.filter((account) => !account.archived)
  const groups = ACCOUNT_KINDS.flatMap(({ kind, label }) => {
    const members = active.filter((account) => account.kind === kind)
    if (members.length === 0) return []
    const total_cents = members.reduce((sum, account) => sum + (account.value_cents ?? 0), 0)
    return [{ kind, label, accounts: members, total_cents }]
  })
  return { groups, archived: accounts.filter((account) => account.archived) }
}

/** "12.400 €", "aprox. 12.400 €" or "Sin valorar". Whole euros: a net worth is read at a glance. */
export function accountValue(account: Account, currency: string): string {
  if (account.value_cents == null) return 'Sin valorar'
  const value = formatMoney(account.value_cents, currency, true)
  return account.approximate ? `aprox. ${value}` : value
}

/** "Tienes 32.400 € y debes 4.720 €". */
export function worthInWords(assets: number, debts: number, currency: string): string {
  const have = `Tienes ${formatMoney(assets, currency, true)}`
  return debts > 0
    ? `${have} y debes ${formatMoney(debts, currency, true)}`
    : `${have} y no debes nada`
}

/** The accounts a bank's file can be of: the ones in use, as the list gives them. */
export function importAccounts(accounts: readonly Account[]): Account[] {
  return accounts.filter((account) => !account.archived)
}

/**
 * The account a file is most likely of: the one that got the latest imported movement, so
 * someone who imports one bank's file every month never has to choose. None when no account
 * has imported movements yet.
 */
export function lastImported(accounts: readonly Account[]): Account | null {
  return importAccounts(accounts).reduce<Account | null>((latest, account) => {
    if (!account.imported_until) return latest
    return latest?.imported_until && latest.imported_until >= account.imported_until
      ? latest
      : account
  }, null)
}

/** "Importada hasta el 30 nov": up to which day an account's movements were imported. */
export function importedUntil(account: Account, reference?: string): string | null {
  if (!account.imported_until) return null
  return `Importada hasta el ${formatDayMonth(account.imported_until, reference)}`
}
