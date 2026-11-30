// Shared expenses in words: what part of a movement is one's own and what is still pending.
// Only the shared-expenses module (Ajustes) shows any of this.
import type { Transaction } from '../../api/client'
import { formatMoney } from '../../lib/money'

type Shared = Pick<
  Transaction,
  'amount_cents' | 'own_cents' | 'split_count' | 'paid_by_me' | 'settled'
>

/** "Compartido entre 3, tu parte 300,00 €"; null when the movement is not shared. */
export function sharedNote(transaction: Shared, currency: string): string | null {
  if (transaction.split_count == null) return null
  const own = formatMoney(transaction.own_cents, currency)
  return `Compartido entre ${transaction.split_count}, tu parte ${own}`
}

/**
 * Who owes what for a shared movement: "Te deben 600,00 €" when you paid it, "Debes 30,00 €"
 * when someone else did, "Saldado" once paid back.
 */
export function pendingNote(transaction: Shared, currency: string): string {
  if (transaction.settled) return 'Saldado'
  return transaction.paid_by_me
    ? `Te deben ${formatMoney(transaction.amount_cents - transaction.own_cents, currency)}`
    : `Debes ${formatMoney(transaction.own_cents, currency)}`
}
