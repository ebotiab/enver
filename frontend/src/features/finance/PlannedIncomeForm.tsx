import { useState, type FormEvent } from 'react'

import { $api, type PlannedIncome } from '../../api/client'
import { monthOf, today } from '../../lib/dates'
import { moneyInput, parseMoney } from '../../lib/money'
import { Button } from '../../ui/Button'
import { DeleteButton } from '../../ui/DeleteButton'
import { FormActions, SelectField, TextField } from '../../ui/Field'
import { monthsInOrder } from './fixed'
import { MonthRangeFields } from './MonthRangeFields'

type Frequency = NonNullable<PlannedIncome['frequency']>

type Props = {
  /** The planned income to edit; omit to add some. */
  income?: PlannedIncome
  onDone: () => void
}

export function PlannedIncomeForm({ income, onDone }: Props) {
  const [name, setName] = useState(income?.name ?? '')
  const [amount, setAmount] = useState(moneyInput(income?.amount_cents))
  const [frequency, setFrequency] = useState<Frequency>(income?.frequency ?? 'monthly')
  const [start, setStart] = useState(income?.start_month ?? monthOf(today()))
  const [end, setEnd] = useState(income?.end_month ?? '')
  const [invalidAmount, setInvalidAmount] = useState(false)
  const [invalidEnd, setInvalidEnd] = useState(false)
  const create = $api.useMutation('post', '/api/planned-incomes')
  const update = $api.useMutation('put', '/api/planned-incomes/{income_id}')
  const remove = $api.useMutation('delete', '/api/planned-incomes/{income_id}')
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
      frequency,
      start_month: start,
      end_month: end === '' ? null : end,
    }
    if (income) {
      const path = { income_id: income.id }
      update.mutate({ params: { path }, body }, { onSuccess: onDone })
    } else create.mutate({ body }, { onSuccess: onDone })
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <TextField
        label="Nombre"
        required
        maxLength={120}
        placeholder="Nómina"
        // oxlint-disable-next-line jsx-a11y/no-autofocus -- the sheet opens to type this
        autoFocus={!income}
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
          label="Se cobra"
          value={frequency}
          onChange={(event) => setFrequency(event.target.value as Frequency)}
        >
          <option value="monthly">Cada mes</option>
          <option value="yearly">Cada año</option>
        </SelectField>
      </div>
      {invalidAmount && (
        <p role="alert" className="-mt-2 text-sm text-danger">
          Escribe un importe mayor que cero, por ejemplo 1.800.
        </p>
      )}
      <MonthRangeFields
        start={start}
        end={end}
        invalid={invalidEnd}
        onStart={(month) => {
          setStart(month)
          setInvalidEnd(false)
        }}
        onEnd={(month) => {
          setEnd(month)
          setInvalidEnd(false)
        }}
      />
      <p className="text-sm text-ink-soft">
        {frequency === 'yearly'
          ? 'Uno anual aparece cada año en el mes del primero. '
          : 'Aparece en cada mes, del primero al último. Para un ingreso de un solo mes, pon el mismo mes en los dos. '}
        Cuenta como previsto, no como cobrado, hasta que anotes el movimiento.
      </p>
      <FormActions>
        {income && (
          <DeleteButton
            disabled={busy}
            onDelete={() =>
              remove.mutate({ params: { path: { income_id: income.id } } }, { onSuccess: onDone })
            }
          />
        )}
        <Button type="submit" disabled={busy}>
          {income ? 'Guardar' : 'Añadir ingreso previsto'}
        </Button>
      </FormActions>
    </form>
  )
}
