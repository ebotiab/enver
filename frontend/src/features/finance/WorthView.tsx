// Patrimonio: the net worth today, how it has moved, the accounts it is made of, and the
// savings goals.
import { PencilLine, Plus } from 'lucide-react'
import { useState } from 'react'

import { $api, type Account } from '../../api/client'
import { useCurrency } from '../../app/session'
import { cx } from '../../lib/cx'
import { formatDayMonth, monthOf, today } from '../../lib/dates'
import { formatMoney } from '../../lib/money'
import { Button } from '../../ui/Button'
import { Empty, LoadError, Loading, Panel, Section } from '../../ui/Page'
import { Sheet } from '../../ui/Sheet'
import { AccountForm } from './AccountForm'
import {
  accountValue,
  gainInWords,
  gainOf,
  groupAccounts,
  importedUntil,
  worthInWords,
} from './accounts'
import { AccountSheet } from './AccountSheet'
import { SavingsGoals } from './SavingsGoals'
import { ValuesSheet } from './ValuesSheet'
import { WorthChart } from './WorthChart'

export function WorthView() {
  const currency = useCurrency()
  // The same request as the current month's tab, so the two share one answer.
  const summary = $api.useQuery('get', '/api/finance/summary', {
    params: { query: { month: monthOf(today()) } },
  })
  const accounts = $api.useQuery('get', '/api/accounts')
  const [adding, setAdding] = useState(false)
  const [updating, setUpdating] = useState(false)
  // The open account is read from the list by id, so the sheet always shows its latest state.
  const [openId, setOpenId] = useState<number | null>(null)

  if (summary.isPending || accounts.isPending) return <Loading />
  if (summary.isLoadingError || accounts.isLoadingError) {
    return (
      <LoadError
        retry={() => {
          void summary.refetch()
          void accounts.refetch()
        }}
      />
    )
  }
  const { groups, archived } = groupAccounts(accounts.data)
  const { assets_cents, debts_cents, net_worth_cents, history } = summary.data
  const open = (account: Account) => setOpenId(account.id)
  const addButton = (
    <Button onClick={() => setAdding(true)}>
      <Plus className="size-5" aria-hidden />
      Añadir cuenta
    </Button>
  )

  return (
    <div className="max-w-2xl">
      {accounts.data.length === 0 ? (
        <Empty action={addButton}>
          Todavía no tienes cuentas. Añade lo que tienes y lo que debes para ver tu patrimonio.
        </Empty>
      ) : (
        <>
          <p className="text-ink-soft">Patrimonio neto</p>
          <p className="font-display text-4xl font-semibold tracking-tight sm:text-5xl">
            {formatMoney(net_worth_cents, currency, true)}
          </p>
          <p className="mt-1 text-ink-soft">{worthInWords(assets_cents, debts_cents, currency)}</p>

          {history.length > 1 && (
            // `min-w-0`: the chart's drawing has proportions, and inside a flex row that gives it
            // a minimum width wider than a phone; this lets it shrink to the panel.
            <Panel className="mt-5 px-4 py-4">
              <WorthChart history={history} />
            </Panel>
          )}
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
            <Button variant="quiet" className="-ml-4" onClick={() => setUpdating(true)}>
              <PencilLine className="size-5" aria-hidden />
              Actualizar valores
            </Button>
            <p className="text-sm text-ink-soft">
              Los valores se actualizan a mano: anotar movimientos no los cambia.
            </p>
          </div>

          {groups.map((group) => (
            <Section
              key={group.kind}
              title={group.label}
              action={
                // No subtotal while nothing in the group has a value: "0 €" would be a guess.
                group.accounts.some((account) => account.value_cents != null) && (
                  <span className="font-medium text-ink-soft">
                    {formatMoney(group.total_cents, currency, true)}
                  </span>
                )
              }
            >
              <AccountList accounts={group.accounts} onOpen={open} />
            </Section>
          ))}
          <div className="mt-6">{addButton}</div>

          {archived.length > 0 && (
            <Section title="Archivadas">
              <AccountList accounts={archived} onOpen={open} dimmed />
            </Section>
          )}
        </>
      )}

      <SavingsGoals accounts={accounts.data} />

      <Sheet open={adding} onClose={() => setAdding(false)} title="Nueva cuenta">
        <AccountForm onDone={() => setAdding(false)} />
      </Sheet>
      <ValuesSheet open={updating} accounts={accounts.data} onClose={() => setUpdating(false)} />
      <AccountSheet
        account={accounts.data.find((account) => account.id === openId)}
        onClose={() => setOpenId(null)}
      />
    </div>
  )
}

function AccountList({
  accounts,
  onOpen,
  dimmed,
}: {
  accounts: Account[]
  onOpen: (account: Account) => void
  /** Archived accounts step back: they no longer count. */
  dimmed?: boolean
}) {
  const currency = useCurrency()
  return (
    <Panel className={cx('divide-y divide-line', dimmed && 'opacity-60')}>
      {accounts.map((account) => {
        const gain = gainOf(account)
        return (
          <button
            key={account.id}
            type="button"
            onClick={() => onOpen(account)}
            className="flex min-h-11 w-full items-center justify-between gap-3 px-4 py-2.5 text-left first:rounded-t-2xl last:rounded-b-2xl hover:bg-accent-soft"
          >
            <span className="min-w-0">
              <span className="block truncate font-medium">{account.name}</span>
              {account.institution && (
                <span className="block truncate text-sm text-ink-soft">{account.institution}</span>
              )}
              {account.imported_until && (
                <span className="block truncate text-sm text-ink-soft">
                  {importedUntil(account)}
                </span>
              )}
              {/* Not cut short: on a phone it takes a second line. */}
              {gain && (
                <span className="block text-sm text-ink-soft">{gainInWords(gain, currency)}</span>
              )}
            </span>
            <span className="shrink-0 text-right">
              <span className={cx('block', account.value_cents == null && 'text-ink-soft')}>
                {accountValue(account, currency)}
              </span>
              {account.value_day && (
                <span className="block text-sm text-ink-soft">
                  {formatDayMonth(account.value_day)}
                </span>
              )}
            </span>
          </button>
        )
      })}
    </Panel>
  )
}
