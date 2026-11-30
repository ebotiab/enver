import { useState, type FormEvent } from 'react'

import { $api, type Account, type SavingsGoal } from '../../api/client'
import { moneyInput, parseMoney } from '../../lib/money'
import { Button } from '../../ui/Button'
import { DeleteButton } from '../../ui/DeleteButton'
import { FormActions, SelectField, TextField } from '../../ui/Field'

type Props = {
  /** The goal to edit; omit to add one. */
  goal?: SavingsGoal
  /** The accounts the savings can be in. */
  accounts: readonly Account[]
  onDone: () => void
}

export function GoalForm({ goal, accounts, onDone }: Props) {
  const [name, setName] = useState(goal?.name ?? '')
  const [target, setTarget] = useState(moneyInput(goal?.target_cents))
  const [day, setDay] = useState(goal?.target_day ?? '')
  const [accountId, setAccountId] = useState(String(goal?.account_id ?? ''))
  const [saved, setSaved] = useState(moneyInput(goal?.saved_cents || null))
  const [invalidTarget, setInvalidTarget] = useState(false)
  const [invalidSaved, setInvalidSaved] = useState(false)
  const create = $api.useMutation('post', '/api/savings-goals')
  const update = $api.useMutation('put', '/api/savings-goals/{goal_id}')
  const remove = $api.useMutation('delete', '/api/savings-goals/{goal_id}')
  const busy = create.isPending || update.isPending || remove.isPending
  // Accounts that are not debts and still count; the goal's own account stays offered.
  const offered = accounts.filter(
    (account) => (account.kind !== 'debt' && !account.archived) || String(account.id) === accountId,
  )

  function submit(event: FormEvent) {
    event.preventDefault()
    const targetCents = parseMoney(target)
    if (!targetCents) {
      setInvalidTarget(true)
      return
    }
    // Empty is nothing saved yet.
    const savedCents = saved.trim() === '' ? 0 : parseMoney(saved)
    if (savedCents === null) {
      setInvalidSaved(true)
      return
    }
    const body = {
      name,
      target_cents: targetCents,
      target_day: day,
      account_id: accountId ? Number(accountId) : null,
      // Kept while the goal has an account, so that it comes back if the account goes.
      saved_cents: accountId ? (goal?.saved_cents ?? 0) : savedCents,
    }
    if (goal) {
      const path = { goal_id: goal.id }
      update.mutate({ params: { path }, body }, { onSuccess: onDone })
    } else create.mutate({ body }, { onSuccess: onDone })
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <TextField
        label="Nombre"
        required
        maxLength={120}
        placeholder="Fondo de emergencia"
        // oxlint-disable-next-line jsx-a11y/no-autofocus -- the sheet opens to type this
        autoFocus={!goal}
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      {/* A date picker is too wide for half a phone: one below the other there. */}
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField
          label="Importe"
          inputMode="decimal"
          placeholder="0,00"
          required
          aria-invalid={invalidTarget}
          value={target}
          onChange={(event) => {
            setTarget(event.target.value)
            setInvalidTarget(false)
          }}
        />
        <TextField
          label="Para el"
          type="date"
          required
          value={day}
          onChange={(event) => setDay(event.target.value)}
        />
      </div>
      {invalidTarget && (
        <p role="alert" className="-mt-2 text-sm text-danger">
          Escribe un importe mayor que cero, por ejemplo 3.000.
        </p>
      )}
      <SelectField
        label="Dónde lo ahorras"
        value={accountId}
        onChange={(event) => setAccountId(event.target.value)}
      >
        <option value="">En ninguna cuenta: lo anoto a mano</option>
        {offered.map((account) => (
          <option key={account.id} value={account.id}>
            {account.name}
          </option>
        ))}
      </SelectField>
      {accountId ? (
        <p className="-mt-2 text-sm text-ink-soft">
          Lo ahorrado es el último valor de la cuenta: se actualiza cuando anotas su valor en
          Patrimonio.
        </p>
      ) : (
        <>
          <TextField
            label="Ahorrado hasta ahora"
            hint="opcional"
            inputMode="decimal"
            placeholder="0,00"
            aria-invalid={invalidSaved}
            value={saved}
            onChange={(event) => {
              setSaved(event.target.value)
              setInvalidSaved(false)
            }}
          />
          {invalidSaved && (
            <p role="alert" className="-mt-2 text-sm text-danger">
              Escribe un importe, por ejemplo 250, o déjalo vacío.
            </p>
          )}
        </>
      )}
      <FormActions>
        {goal && (
          <DeleteButton
            disabled={busy}
            onDelete={() =>
              remove.mutate({ params: { path: { goal_id: goal.id } } }, { onSuccess: onDone })
            }
          />
        )}
        <Button type="submit" disabled={busy}>
          {goal ? 'Guardar' : 'Añadir objetivo'}
        </Button>
      </FormActions>
    </form>
  )
}
