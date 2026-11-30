import { useState, type FormEvent } from 'react'

import { $api, type Transaction } from '../../api/client'
import { today } from '../../lib/dates'
import { moneyInput, parseMoney } from '../../lib/money'
import { Button } from '../../ui/Button'
import { DeleteButton } from '../../ui/DeleteButton'
import { FormActions, SelectField, TextField } from '../../ui/Field'
import { KIND_LABELS } from './labels'

type Kind = Transaction['kind']

type Props = {
  /** The movement to edit; omit to record one. */
  transaction?: Transaction
  onDone: () => void
}

export function TransactionForm({ transaction, onDone }: Props) {
  const categories = $api.useQuery('get', '/api/categories')
  const [amount, setAmount] = useState(moneyInput(transaction?.amount_cents))
  const [description, setDescription] = useState(transaction?.description ?? '')
  const [kind, setKind] = useState<Kind>(transaction?.kind ?? 'expense')
  const [categoryId, setCategoryId] = useState(String(transaction?.category_id ?? ''))
  const [day, setDay] = useState(transaction?.day ?? today())
  const [invalid, setInvalid] = useState(false)
  const create = $api.useMutation('post', '/api/transactions')
  const update = $api.useMutation('put', '/api/transactions/{transaction_id}')
  const remove = $api.useMutation('delete', '/api/transactions/{transaction_id}')
  const busy = create.isPending || update.isPending || remove.isPending
  const categorized = kind === 'expense' || kind === 'refund'

  function submit(event: FormEvent) {
    event.preventDefault()
    const cents = parseMoney(amount)
    if (!cents) {
      setInvalid(true)
      return
    }
    const body = {
      day,
      description,
      amount_cents: cents,
      kind,
      category_id: categorized && categoryId ? Number(categoryId) : null,
      account: transaction?.account ?? '',
      source: transaction?.source ?? 'manual',
    }
    if (transaction) {
      const path = { transaction_id: transaction.id }
      update.mutate({ params: { path }, body }, { onSuccess: onDone })
    } else create.mutate({ body }, { onSuccess: onDone })
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <div className="grid grid-cols-[1fr_auto] gap-3">
        <TextField
          label="Importe"
          inputMode="decimal"
          placeholder="0,00"
          required
          // oxlint-disable-next-line jsx-a11y/no-autofocus -- the sheet opens to type this
          autoFocus={!transaction}
          aria-invalid={invalid}
          value={amount}
          onChange={(event) => {
            setAmount(event.target.value)
            setInvalid(false)
          }}
        />
        <SelectField
          label="Tipo"
          value={kind}
          onChange={(event) => setKind(event.target.value as Kind)}
        >
          {Object.entries(KIND_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </SelectField>
      </div>
      {invalid && (
        <p role="alert" className="-mt-2 text-sm text-danger">
          Escribe un importe mayor que cero, por ejemplo 12,50.
        </p>
      )}
      <TextField
        label="Concepto"
        required
        maxLength={200}
        value={description}
        onChange={(event) => setDescription(event.target.value)}
      />
      <div className="grid grid-cols-2 gap-3">
        {categorized && (
          <SelectField
            label="Categoría"
            value={categoryId}
            onChange={(event) => setCategoryId(event.target.value)}
          >
            <option value="">Sin categoría</option>
            {categories.data
              ?.filter((category) => !category.archived || String(category.id) === categoryId)
              .map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
          </SelectField>
        )}
        <TextField
          label="Día"
          type="date"
          required
          value={day}
          onChange={(event) => setDay(event.target.value)}
        />
      </div>
      <FormActions>
        {transaction && (
          <DeleteButton
            disabled={busy}
            onDelete={() =>
              remove.mutate(
                { params: { path: { transaction_id: transaction.id } } },
                { onSuccess: onDone },
              )
            }
          />
        )}
        <Button type="submit" disabled={busy}>
          {transaction ? 'Guardar' : 'Anotar'}
        </Button>
      </FormActions>
    </form>
  )
}
