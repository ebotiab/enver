// The net worth, account by account: the kinds of account in the order they are listed, the
// groups with their subtotals and how a value is written.
import type { Account, FinanceSummary } from '../../api/client'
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

/** The kinds of account money is put into to grow: the ones that say what was contributed. */
const INVESTED: readonly AccountKind[] = ['investment', 'pension', 'crypto']

export function isInvested(account: Account): boolean {
  return INVESTED.includes(account.kind)
}

/** The accounts an investment or a withdrawal can be linked to: the ones in use. */
export function investedAccounts(accounts: readonly Account[]): Account[] {
  return accounts.filter((account) => !account.archived && isInvested(account))
}

export type Gain = {
  contributed_cents: number
  /** The value less what was put in: negative when it is worth less. */
  gain_cents: number
  /** The gain over what was put in, in whole per cent; null when nothing is left put in. */
  percent: number | null
}

/**
 * What was put into an account against what it is worth. None for an account that is not an
 * investment, has no linked contribution or has no value yet: unknown is never shown as zero.
 */
export function gainOf(account: Account): Gain | null {
  const { contributed_cents, value_cents } = account
  if (!isInvested(account) || contributed_cents == null || value_cents == null) return null
  const gain_cents = value_cents - contributed_cents
  return {
    contributed_cents,
    gain_cents,
    percent: contributed_cents > 0 ? Math.round((gain_cents / contributed_cents) * 100) : null,
  }
}

/** "+5.360 € (+37 %)", "−240 € (−2 %)" or "+5.360 €" when there is no percentage. */
export function gainAmount(gain: Gain, currency: string): string {
  const sign = (value: number) => (value < 0 ? '−' : '+')
  const amount = `${sign(gain.gain_cents)}${formatMoney(Math.abs(gain.gain_cents), currency, true)}`
  if (gain.percent === null) return amount
  return `${amount} (${sign(gain.gain_cents)}${Math.abs(gain.percent)} %)`
}

/** "Aportado 14.600 € · +5.360 € (+37 %)": the line under an investment's name. */
export function gainInWords(gain: Gain, currency: string): string {
  return `Aportado ${formatMoney(gain.contributed_cents, currency, true)} · ${gainAmount(gain, currency)}`
}

type WorthPoint = FinanceSummary['history'][number]

/** The parts of the net worth its chart tells apart, bottom to top, with their colours. */
export const HOLDINGS = [
  { key: 'cash_cents', label: 'Efectivo', colour: 'var(--hold-cash)' },
  { key: 'investment_cents', label: 'Inversiones', colour: 'var(--hold-investment)' },
  { key: 'pension_cents', label: 'Pensiones', colour: 'var(--hold-pension)' },
] as const satisfies readonly { key: keyof WorthPoint; label: string; colour: string }[]

/** The holdings that ever had something in the history: one that never did is not drawn. */
export function holdingsIn(history: readonly WorthPoint[]) {
  return HOLDINGS.filter((holding) => history.some((point) => point[holding.key] > 0))
}
