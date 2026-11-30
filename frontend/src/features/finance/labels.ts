import type { Transaction } from '../../api/client'

/** What each kind of movement is called. Only expenses, minus refunds, count as spending. */
export const KIND_LABELS: Record<Transaction['kind'], string> = {
  expense: 'Gasto',
  income: 'Ingreso',
  refund: 'Devolución',
  investment: 'Inversión',
  withdrawal: 'Retirada',
  transfer: 'Traspaso',
}
