import { useState, type FormEvent } from 'react'

import { $api, type Category } from '../../api/client'
import { statusOf } from '../../api/errors'
import { moneyInput, parseMoney } from '../../lib/money'
import { Button } from '../../ui/Button'
import { DeleteButton } from '../../ui/DeleteButton'
import { CheckField, FormActions, TextField } from '../../ui/Field'

const NAME_TAKEN = 'Ya hay una categoría con ese nombre.'

type Props = {
  /** The category to edit; omit to add one. */
  category?: Category
  /** Where a new category goes: after the existing ones. */
  position: number
  /** What a new category files: spending (the default) or income. */
  kind?: Category['kind']
  onDone: () => void
}

export function CategoryForm({ category, position, kind = 'expense', onDone }: Props) {
  // An income category has no budget: nothing is planned to be spent on it.
  const income = (category?.kind ?? kind) === 'income'
  const [name, setName] = useState(category?.name ?? '')
  const [budget, setBudget] = useState(moneyInput(category?.monthly_budget_cents))
  const [archived, setArchived] = useState(category?.archived ?? false)
  const [invalid, setInvalid] = useState(false)
  const [taken, setTaken] = useState(false)
  const create = $api.useMutation('post', '/api/categories')
  const update = $api.useMutation('put', '/api/categories/{category_id}')
  const remove = $api.useMutation('delete', '/api/categories/{category_id}')
  const busy = create.isPending || update.isPending || remove.isPending

  function submit(event: FormEvent) {
    event.preventDefault()
    // An empty budget means none; zero is a budget ("nothing on this").
    const cents = budget.trim() === '' ? null : parseMoney(budget)
    if (budget.trim() !== '' && cents === null) {
      setInvalid(true)
      return
    }
    const body = {
      name,
      monthly_budget_cents: cents,
      position: category?.position ?? position,
      archived,
      kind: category?.kind ?? kind,
    }
    const options = {
      onSuccess: onDone,
      onError: (error: unknown) => {
        if (statusOf(error) === 409) setTaken(true)
      },
    }
    if (category) update.mutate({ params: { path: { category_id: category.id } }, body }, options)
    else create.mutate({ body }, options)
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <TextField
        label="Nombre"
        required
        maxLength={80}
        placeholder={income ? 'Nómina' : 'Alimentación'}
        // oxlint-disable-next-line jsx-a11y/no-autofocus -- the sheet opens to type this
        autoFocus={!category}
        aria-invalid={taken}
        value={name}
        onChange={(event) => {
          setName(event.target.value)
          setTaken(false)
        }}
      />
      {taken && (
        <p role="alert" className="-mt-2 text-sm text-danger">
          {NAME_TAKEN}
        </p>
      )}
      {!income && (
        <TextField
          label="Presupuesto al mes"
          hint="opcional"
          inputMode="decimal"
          placeholder="0,00"
          aria-invalid={invalid}
          value={budget}
          onChange={(event) => {
            setBudget(event.target.value)
            setInvalid(false)
          }}
        />
      )}
      {invalid && (
        <p role="alert" className="-mt-2 text-sm text-danger">
          Escribe un importe, por ejemplo 300, o déjalo vacío.
        </p>
      )}
      {category && (
        <>
          <CheckField
            label="Archivada"
            hint={
              income
                ? 'Deja de ofrecerse al anotar ingresos y conserva sus movimientos.'
                : 'Deja de ofrecerse al anotar gastos y conserva sus movimientos.'
            }
            checked={archived}
            onChange={(event) => setArchived(event.target.checked)}
          />
          <p className="text-sm text-ink-soft">
            Si la eliminas, sus movimientos se quedan sin categoría.
          </p>
        </>
      )}
      <FormActions>
        {category && (
          <DeleteButton
            disabled={busy}
            onDelete={() =>
              remove.mutate(
                { params: { path: { category_id: category.id } } },
                { onSuccess: onDone },
              )
            }
          />
        )}
        <Button type="submit" disabled={busy}>
          {category ? 'Guardar' : 'Añadir categoría'}
        </Button>
      </FormActions>
    </form>
  )
}
