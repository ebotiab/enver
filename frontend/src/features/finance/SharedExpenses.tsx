// Compartido: the month's shared expenses (the shared-expenses module, on in Ajustes). Their
// total, your part of it (the only part that counts as spent) and what is still pending, with a
// tick to mark each one settled.
import { $api, type Transaction } from '../../api/client'
import { formatMonth } from '../../lib/dates'
import { formatMoney } from '../../lib/money'
import { Empty, LoadError, Loading, Panel, Section } from '../../ui/Page'
import { Tick } from '../../ui/Tick'
import { pendingNote, sharedNote } from './shared'

type Props = { month: string; currency: string }

export function SharedExpenses({ month, currency }: Props) {
  const shared = $api.useQuery('get', '/api/finance/shared', {
    params: { query: { month } },
  })
  const update = $api.useMutation('put', '/api/transactions/{transaction_id}')

  function settle(transaction: Transaction, settled: boolean) {
    const { id, own_cents: _own, ...body } = transaction
    update.mutate({ params: { path: { transaction_id: id } }, body: { ...body, settled } })
  }

  return (
    <Section title="Compartido">
      {shared.isPending ? (
        <Loading />
      ) : shared.isLoadingError ? (
        <LoadError retry={() => void shared.refetch()} />
      ) : shared.data.transactions.length === 0 ? (
        <Empty>
          No hay gastos compartidos en {formatMonth(month).toLowerCase()}. Al anotar un gasto,
          márcalo como compartido.
        </Empty>
      ) : (
        <>
          <Panel className="divide-y divide-line">
            <Row label="Total compartido" cents={shared.data.total_cents} currency={currency} />
            <Row label="Tu parte" cents={shared.data.own_cents} currency={currency} />
            <Row label="Te deben" cents={shared.data.to_collect_cents} currency={currency} />
            <Row label="Debes" cents={shared.data.to_pay_cents} currency={currency} />
          </Panel>
          <Panel className="mt-3 divide-y divide-line">
            {shared.data.transactions.map((transaction) => (
              <div key={transaction.id} className="flex items-center gap-3 px-4 py-2.5">
                <Tick
                  checked={transaction.settled}
                  label={`Saldado: ${transaction.description}`}
                  disabled={update.isPending}
                  onChange={(settled) => settle(transaction, settled)}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{transaction.description}</span>
                  {/* The note wraps: on a phone it is the whole point of the row. */}
                  <span className="block text-sm text-ink-soft">
                    {sharedNote(transaction, currency)}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block">{formatMoney(transaction.amount_cents, currency)}</span>
                  <span className="block text-sm text-ink-soft">
                    {pendingNote(transaction, currency)}
                  </span>
                </span>
              </div>
            ))}
          </Panel>
        </>
      )}
    </Section>
  )
}

function Row({ label, cents, currency }: { label: string; cents: number; currency: string }) {
  return (
    <p className="flex items-baseline justify-between gap-3 px-4 py-3">
      <span className="text-ink-soft">{label}</span>
      <span>{formatMoney(cents, currency)}</span>
    </p>
  )
}
