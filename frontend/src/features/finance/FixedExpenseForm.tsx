import { useState, type FormEvent } from 'react'

import { $api, type FixedExpense } from '../../api/client'
import { monthOf, today } from '../../lib/dates'
import { moneyInput, parseMoney } from '../../lib/money'
import { Button } from '../../ui/Button'
import { DeleteButton } from '../../ui/DeleteButton'
import { FormActions, SelectField, TextField } from '../../ui/Field'
import { monthsInOrder } from './fixed'

type Frequency = NonNullable<FixedExpense['frequency']>

/** A month as the API writes it, for the browsers that show `type="month"` as plain text. */
const MONTH_PATTERN = '\\d{4}-(0[1-9]|1[0-2])'

type Props = {
  /** The fixed expense to edit; omit to add one. */
  expense?: FixedExpense
  onDone: () => void
}

export function FixedExpenseForm({ expense, onDone }: Props) {
  const categories = $api.useQuery('get', '/api/categories')
  const [name, setName] = useState(expense?.name ?? '')
  const [amount, setAmount] = useState(moneyInput(expense?.amount_cents))
  const [frequency, setFrequency] = useState<Frequency>(expense?.frequency ?? 'monthly')
  const [categoryId, setCategoryId] = useState(String(expense?.category_id ?? ''))
  const [start, setStart] = useState(expense?.start_month ?? monthOf(today()))
  const [end, setEnd] = useState(expense?.end_month ?? '')
  const [invalidAmount, setInvalidAmount] = useState(false)
  const [invalidEnd, setInvalidEnd] = useState(false)
  const create = $api.useMutation('post', '/api/fixed-expenses')
  const update = $api.useMutation('put', '/api/fixed-expenses/{expense_id}')
  const remove = $api.useMutation('delete', '/api/fixed-expenses/{expense_id}')
  const busy = create.isPending || update.isPending || remove.isPending

  function submit(event: FormEvent) {
    event.preventDefault()
    const cents = parseMoney(amount)
    if (!cents) {
      setInvalidAmount(true)
      return
    }
    if (!monthsInOrder(start, end)) {
      setInvalidEnd(true)
      return
    }
    const body = {
      name,
      amount_cents: cents,
      category_id: categoryId ? Number(categoryId) : null,
      frequency,
      start_month: start,
      end_month: end === '' ? null : end,
    }
    if (expense) {
      const path = { expense_id: expense.id }
      update.mutate({ params: { path }, body }, { onSuccess: onDone })
    } else create.mutate({ body }, { onSuccess: onDone })
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <TextField
        label="Nombre"
        required
        maxLength={120}
        placeholder="Gimnasio"
        // oxlint-disable-next-line jsx-a11y/no-autofocus -- the sheet opens to type this
        autoFocus={!expense}
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <div className="grid grid-cols-2 gap-3">
        <TextField
          label="Importe"
          inputMode="decimal"
          placeholder="0,00"
          required
          aria-invalid={invalidAmount}
          value={amount}
          onChange={(event) => {
            setAmount(event.target.value)
            setInvalidAmount(false)
          }}
        />
        <SelectField
          label="Se paga"
          value={frequency}
          onChange={(event) => setFrequency(event.target.value as Frequency)}
        >
          <option value="monthly">Cada mes</option>
          <option value="yearly">Cada año</option>
        </SelectField>
      </div>
      {invalidAmount && (
        <p role="alert" className="-mt-2 text-sm text-danger">
          Escribe un importe mayor que cero, por ejemplo 9,99.
        </p>
      )}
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
      {/* A month picker is too wide for half a phone: one below the other there. */}
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField
          label="Primer mes"
          type="month"
          required
          pattern={MONTH_PATTERN}
          placeholder="2026-01"
          value={start}
          onChange={(event) => {
            setStart(event.target.value)
            setInvalidEnd(false)
          }}
        />
        <TextField
          label="Último mes"
          hint="opcional"
          type="month"
          pattern={MONTH_PATTERN}
          placeholder="2026-12"
          aria-invalid={invalidEnd}
          value={end}
          onChange={(event) => {
            setEnd(event.target.value)
            setInvalidEnd(false)
          }}
        />
      </div>
      {invalidEnd && (
        <p role="alert" className="-mt-2 text-sm text-danger">
          El último mes no puede ser anterior al primero.
        </p>
      )}
      <p className="text-sm text-ink-soft">
        {frequency === 'yearly'
          ? 'Uno anual aparece cada año en el mes del primero. '
          : 'Aparece en cada mes, del primero al último. '}
        Cuenta como previsto, no como gastado, hasta que anotes el movimiento.
      </p>
      <FormActions>
        {expense && (
          <DeleteButton
            disabled={busy}
            onDelete={() =>
              remove.mutate({ params: { path: { expense_id: expense.id } } }, { onSuccess: onDone })
            }
          />
        )}
        <Button type="submit" disabled={busy}>
          {expense ? 'Guardar' : 'Añadir gasto fijo'}
        </Button>
      </FormActions>
    </form>
  )
}
