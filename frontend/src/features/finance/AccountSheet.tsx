// One account, opened from the net worth: record what it is worth now, look at (and correct)
// what it was worth before, and change the account itself.
import { Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'

import { $api, type Account } from '../../api/client'
import { useCurrency } from '../../app/session'
import { formatDayMonth, today } from '../../lib/dates'
import { formatMoney, parseMoney } from '../../lib/money'
import { Button, IconButton } from '../../ui/Button'
import { CheckField, FormActions, TextField } from '../../ui/Field'
import { LoadError } from '../../ui/Page'
import { Sheet } from '../../ui/Sheet'
import { AccountForm } from './AccountForm'
import { gainAmount, gainOf, isInvested } from './accounts'

type Props = {
  /** The account to show; the sheet is closed without one. */
  account: Account | undefined
  onClose: () => void
}

export function AccountSheet({ account, onClose }: Props) {
  return (
    <Sheet open={account !== undefined} onClose={onClose} title={account?.name ?? ''}>
      {account && (
        // `key`: another account starts with fresh forms.
        <div key={account.id}>
          <Contributed account={account} />
          <ValuationForm account={account} onDone={onClose} />
          <section className="mt-6 border-t border-line pt-5">
            <h3 className="mb-2 font-semibold tracking-tight">Valores anteriores</h3>
            <Valuations account={account} />
          </section>
          <section className="mt-6 border-t border-line pt-5">
            <h3 className="mb-3 font-semibold tracking-tight">Datos de la cuenta</h3>
            <AccountForm account={account} onDone={onClose} />
          </section>
        </div>
      )}
    </Sheet>
  )
}

/** What was put into an investment against what it is worth, or how to get to see it. */
function Contributed({ account }: { account: Account }) {
  const currency = useCurrency()
  const gain = gainOf(account)
  if (!isInvested(account)) return null
  if (!gain) {
    return (
      <p className="mb-5 text-sm text-ink-soft">
        {account.contributed_cents == null
          ? 'Para ver lo aportado frente a lo que vale, elige esta cuenta al anotar una inversión o una retirada.'
          : 'Anota lo que vale para ver lo aportado frente a su valor.'}
      </p>
    )
  }
  const parts = [
    ['Aportado', formatMoney(gain.contributed_cents, currency, true)],
    ['Valor', formatMoney(account.value_cents ?? 0, currency, true)],
    [gain.gain_cents < 0 ? 'Pérdida' : 'Ganancia', gainAmount(gain, currency)],
  ] as const
  return (
    <dl className="mb-5 grid grid-cols-3 gap-3 rounded-2xl border border-line px-4 py-3">
      {parts.map(([name, amount]) => (
        <div key={name} className="min-w-0">
          <dt className="text-sm text-ink-soft">{name}</dt>
          <dd className="font-medium">{amount}</dd>
        </div>
      ))}
    </dl>
  )
}

/** What the account is worth on a day. One value per day: saving the same day again replaces it. */
function ValuationForm({ account, onDone }: { account: Account; onDone: () => void }) {
  const [value, setValue] = useState('')
  const [day, setDay] = useState(today())
  const [approximate, setApproximate] = useState(false)
  const [invalid, setInvalid] = useState(false)
  const save = $api.useMutation('put', '/api/accounts/{account_id}/values/{day}')

  function submit(event: FormEvent) {
    event.preventDefault()
    // Zero is a value too: an emptied account, a debt paid off.
    const cents = parseMoney(value)
    if (cents === null) {
      setInvalid(true)
      return
    }
    save.mutate(
      {
        params: { path: { account_id: account.id, day } },
        body: { value_cents: cents, approximate },
      },
      { onSuccess: onDone },
    )
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <div className="grid grid-cols-2 gap-3">
        <TextField
          label={account.kind === 'debt' ? 'Lo que debes' : 'Valor'}
          inputMode="decimal"
          placeholder="0,00"
          required
          aria-invalid={invalid}
          value={value}
          onChange={(event) => {
            setValue(event.target.value)
            setInvalid(false)
          }}
        />
        <TextField
          label="Día"
          type="date"
          required
          value={day}
          onChange={(event) => setDay(event.target.value)}
        />
      </div>
      {invalid && (
        <p role="alert" className="-mt-2 text-sm text-danger">
          Escribe un importe, por ejemplo 1.250,00.
        </p>
      )}
      <CheckField
        label="Es aproximado"
        checked={approximate}
        onChange={(event) => setApproximate(event.target.checked)}
      />
      <FormActions>
        <Button type="submit" disabled={save.isPending}>
          Guardar valor
        </Button>
      </FormActions>
    </form>
  )
}

/** How many past values show before asking for the rest: enough to see the last half year. */
const RECENT = 6

function Valuations({ account }: { account: Account }) {
  const currency = useCurrency()
  const values = $api.useQuery('get', '/api/accounts/{account_id}/values', {
    params: { path: { account_id: account.id } },
  })
  const remove = $api.useMutation('delete', '/api/accounts/{account_id}/values/{day}')
  // Removing takes two taps, as everywhere: the first asks, the second removes.
  const [asking, setAsking] = useState<string | null>(null)
  const [showAll, setShowAll] = useState(false)

  if (values.isPending) return <p className="text-ink-faint">Cargando…</p>
  if (values.isLoadingError) return <LoadError retry={() => void values.refetch()} />
  if (values.data.length === 0) {
    return <p className="text-ink-soft">Todavía no tiene ningún valor anotado.</p>
  }
  // The API gives them oldest first; the latest is what matters here.
  const newestFirst = values.data.toReversed()
  const shown = showAll ? newestFirst : newestFirst.slice(0, RECENT)

  return (
    <>
      <ul className="divide-y divide-line">
        {shown.map((valuation) => (
          <li key={valuation.day} className="flex min-h-11 items-center gap-3">
            <span className="min-w-0 flex-1 text-ink-soft">{formatDayMonth(valuation.day)}</span>
            <span className="shrink-0">
              {valuation.approximate && 'aprox. '}
              {formatMoney(valuation.value_cents, currency)}
            </span>
            {asking === valuation.day ? (
              <Button
                variant="danger"
                className="-mr-4"
                disabled={remove.isPending}
                onClick={() =>
                  remove.mutate({
                    params: { path: { account_id: account.id, day: valuation.day } },
                  })
                }
              >
                Sí, eliminar
              </Button>
            ) : (
              <IconButton
                label={`Eliminar el valor del ${formatDayMonth(valuation.day)}`}
                className="-mr-2"
                onClick={() => setAsking(valuation.day)}
              >
                <Trash2 className="size-5" aria-hidden />
              </IconButton>
            )}
          </li>
        ))}
      </ul>
      {newestFirst.length > RECENT && !showAll && (
        <Button variant="quiet" className="mt-2 -ml-4" onClick={() => setShowAll(true)}>
          Ver los {newestFirst.length} valores
        </Button>
      )}
    </>
  )
}
