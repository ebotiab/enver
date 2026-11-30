import { useState, type FormEvent } from 'react'

import { $api, type Account } from '../../api/client'
import { today } from '../../lib/dates'
import { parseMoney } from '../../lib/money'
import { Button } from '../../ui/Button'
import { DeleteButton } from '../../ui/DeleteButton'
import { CheckField, FormActions, SelectField, TextField } from '../../ui/Field'
import { ACCOUNT_KINDS, type AccountKind } from './accounts'

type Props = {
  /** The account to edit; omit to add one. */
  account?: Account
  onDone: () => void
}

export function AccountForm({ account, onDone }: Props) {
  const [name, setName] = useState(account?.name ?? '')
  const [institution, setInstitution] = useState(account?.institution ?? '')
  const [kind, setKind] = useState<AccountKind>(account?.kind ?? 'cash')
  const [archived, setArchived] = useState(account?.archived ?? false)
  const [value, setValue] = useState('')
  const [invalid, setInvalid] = useState(false)
  const create = $api.useMutation('post', '/api/accounts')
  const saveValue = $api.useMutation('put', '/api/accounts/{account_id}/values/{day}')
  const update = $api.useMutation('put', '/api/accounts/{account_id}')
  const remove = $api.useMutation('delete', '/api/accounts/{account_id}')
  const busy = create.isPending || saveValue.isPending || update.isPending || remove.isPending

  function submit(event: FormEvent) {
    event.preventDefault()
    const body = { name, institution, kind, archived }
    if (account) {
      update.mutate({ params: { path: { account_id: account.id } }, body }, { onSuccess: onDone })
      return
    }
    const cents = value.trim() === '' ? null : parseMoney(value)
    if (value.trim() !== '' && cents === null) {
      setInvalid(true)
      return
    }
    create.mutate(
      { body },
      {
        onSuccess: (created) => {
          if (cents === null) return onDone()
          // What it is worth now is today's valuation. If only that fails, the account exists:
          // close anyway so that a second try does not add it twice.
          saveValue.mutate(
            {
              params: { path: { account_id: created.id, day: today() } },
              body: { value_cents: cents, approximate: false },
            },
            { onSettled: onDone },
          )
        },
      },
    )
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <TextField
        label="Nombre"
        required
        maxLength={120}
        placeholder="Cuenta corriente"
        // oxlint-disable-next-line jsx-a11y/no-autofocus -- the sheet opens to type this
        autoFocus={!account}
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <div className="grid grid-cols-2 gap-3">
        <TextField
          label="Entidad"
          hint="opcional"
          maxLength={120}
          value={institution}
          onChange={(event) => setInstitution(event.target.value)}
        />
        <SelectField
          label="Tipo"
          value={kind}
          onChange={(event) => setKind(event.target.value as AccountKind)}
        >
          {ACCOUNT_KINDS.map((option) => (
            <option key={option.kind} value={option.kind}>
              {option.one}
            </option>
          ))}
        </SelectField>
      </div>
      {account ? (
        <CheckField
          label="Archivada"
          hint="Conserva su historial y deja de contar en el patrimonio."
          checked={archived}
          onChange={(event) => setArchived(event.target.checked)}
        />
      ) : (
        <TextField
          label={kind === 'debt' ? 'Lo que debes hoy' : 'Valor de hoy'}
          hint="opcional"
          inputMode="decimal"
          placeholder="0,00"
          aria-invalid={invalid}
          value={value}
          onChange={(event) => {
            setValue(event.target.value)
            setInvalid(false)
          }}
        />
      )}
      {invalid && (
        <p role="alert" className="-mt-2 text-sm text-danger">
          Escribe un importe, por ejemplo 1.250,00, o déjalo vacío.
        </p>
      )}
      {account && (
        <p className="text-sm text-ink-soft">Al eliminarla se borran también sus valores.</p>
      )}
      <FormActions>
        {account && (
          <DeleteButton
            disabled={busy}
            onDelete={() =>
              remove.mutate({ params: { path: { account_id: account.id } } }, { onSuccess: onDone })
            }
          />
        )}
        <Button type="submit" disabled={busy}>
          {account ? 'Guardar cuenta' : 'Añadir cuenta'}
        </Button>
      </FormActions>
    </form>
  )
}
