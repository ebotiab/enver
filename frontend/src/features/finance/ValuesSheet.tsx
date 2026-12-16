// Every account's value in one sheet: what each is worth on a day, written down in one go (the
// monthly look at the banks). Only the accounts that get an amount are saved; the others keep
// the value they had.
import { useState, type FormEvent } from 'react'

import { $api, type Account } from '../../api/client'
import { useCurrency } from '../../app/session'
import { today } from '../../lib/dates'
import { parseMoney } from '../../lib/money'
import { Button } from '../../ui/Button'
import { FormActions, TextField } from '../../ui/Field'
import { Sheet } from '../../ui/Sheet'
import { accountValue, groupAccounts } from './accounts'

type Props = {
  open: boolean
  accounts: readonly Account[]
  onClose: () => void
}

export function ValuesSheet({ open, accounts, onClose }: Props) {
  return (
    <Sheet open={open} onClose={onClose} title="Actualizar valores" tall>
      {open && <ValuesForm accounts={accounts} onDone={onClose} />}
    </Sheet>
  )
}

function ValuesForm({ accounts, onDone }: { accounts: readonly Account[]; onDone: () => void }) {
  const currency = useCurrency()
  const [day, setDay] = useState(today())
  const [written, setWritten] = useState<Record<number, string>>({})
  const [checked, setChecked] = useState(false)
  const save = $api.useMutation('put', '/api/account-values/{day}')
  const { groups } = groupAccounts(accounts)
  const filled = Object.entries(written).filter(([, text]) => text.trim() !== '')
  // Zero is a value too: an emptied account, a debt paid off.
  const wrong = (id: number) =>
    checked && (written[id] ?? '').trim() !== '' && parseMoney(written[id] ?? '') === null

  function submit(event: FormEvent) {
    event.preventDefault()
    const values = filled.map(([id, text]) => ({
      account_id: Number(id),
      value_cents: parseMoney(text),
    }))
    const valid = values.filter(
      (value): value is { account_id: number; value_cents: number } => value.value_cents !== null,
    )
    if (valid.length !== values.length) {
      setChecked(true)
      return
    }
    save.mutate(
      {
        params: { path: { day } },
        body: { values: valid.map((value) => ({ ...value, approximate: false })) },
      },
      { onSuccess: onDone },
    )
  }

  return (
    <form onSubmit={submit} className="grid gap-5">
      <p className="text-ink-soft">
        Escribe lo que vale hoy cada cuenta. Las que dejes en blanco se quedan como están.
      </p>
      <TextField
        label="Día"
        type="date"
        required
        value={day}
        onChange={(event) => setDay(event.target.value)}
      />
      {groups.map((group) => (
        <fieldset key={group.kind} className="grid gap-3">
          <legend className="mb-2 font-semibold tracking-tight">{group.label}</legend>
          {group.accounts.map((account) => (
            <TextField
              key={account.id}
              label={account.name}
              hint={`ahora ${accountValue(account, currency).toLowerCase()}`}
              inputMode="decimal"
              placeholder="0,00"
              aria-invalid={wrong(account.id)}
              value={written[account.id] ?? ''}
              onChange={(event) =>
                setWritten((before) => ({ ...before, [account.id]: event.target.value }))
              }
            />
          ))}
        </fieldset>
      ))}
      {checked && groups.some((group) => group.accounts.some((account) => wrong(account.id))) && (
        <p role="alert" className="-mt-2 text-sm text-danger">
          Hay un importe que no se entiende. Escríbelo así: 1.250,00.
        </p>
      )}
      <FormActions>
        <Button type="submit" disabled={save.isPending || filled.length === 0}>
          {filled.length > 1 ? `Guardar ${filled.length} valores` : 'Guardar valores'}
        </Button>
      </FormActions>
    </form>
  )
}
