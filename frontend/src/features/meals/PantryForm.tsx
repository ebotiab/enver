import { useState, type FormEvent } from 'react'

import { $api, type PantryItem } from '../../api/client'
import { statusOf } from '../../api/errors'
import { parseNumber } from '../../lib/money'
import { Button } from '../../ui/Button'
import { DeleteButton } from '../../ui/DeleteButton'
import { FormActions, TextField } from '../../ui/Field'
import { quantityInput } from './amounts'

type Props = {
  /** The item to edit; omit to add one. */
  item?: PantryItem
  onDone: () => void
}

export function PantryForm({ item, onDone }: Props) {
  const [name, setName] = useState(item?.name ?? '')
  const [quantity, setQuantity] = useState(quantityInput(item?.quantity))
  const [unit, setUnit] = useState(item?.unit ?? '')
  const [note, setNote] = useState(item?.note ?? '')
  const [invalid, setInvalid] = useState(false)
  const [duplicate, setDuplicate] = useState(false)
  const create = $api.useMutation('post', '/api/pantry')
  const update = $api.useMutation('put', '/api/pantry/{item_id}')
  const remove = $api.useMutation('delete', '/api/pantry/{item_id}')
  const busy = create.isPending || update.isPending || remove.isPending

  function submit(event: FormEvent) {
    event.preventDefault()
    const amount = quantity.trim() === '' ? null : parseNumber(quantity)
    // The API's limit; an empty quantity is fine and means "there is some".
    if (quantity.trim() !== '' && (amount === null || amount > 1_000_000)) {
      setInvalid(true)
      return
    }
    setDuplicate(false)
    const body = { name: name.trim(), quantity: amount, unit: unit.trim(), note }
    const options = {
      onSuccess: onDone,
      // The same product and unit is already in the pantry: say so here, by the field.
      onError: (error: unknown) => {
        if (statusOf(error) === 409) setDuplicate(true)
      },
    }
    if (item) update.mutate({ params: { path: { item_id: item.id } }, body }, options)
    else create.mutate({ body }, options)
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <TextField
        label="Producto"
        required
        maxLength={120}
        placeholder="Arroz"
        // oxlint-disable-next-line jsx-a11y/no-autofocus -- the sheet opens to type this
        autoFocus={!item}
        value={name}
        onChange={(event) => {
          setName(event.target.value)
          setDuplicate(false)
        }}
      />
      <div className="grid gap-1.5">
        <div className="grid grid-cols-2 gap-3">
          <TextField
            label="Cantidad"
            hint="opcional"
            inputMode="decimal"
            aria-invalid={invalid}
            value={quantity}
            onChange={(event) => {
              setQuantity(event.target.value)
              setInvalid(false)
            }}
          />
          <TextField
            label="Unidad"
            hint="opcional"
            maxLength={20}
            placeholder="g, ml, latas"
            autoCapitalize="none"
            value={unit}
            onChange={(event) => {
              setUnit(event.target.value)
              setDuplicate(false)
            }}
          />
        </div>
        {invalid ? (
          <p role="alert" className="text-sm text-danger">
            Escribe la cantidad con números, como 500 o 1,5.
          </p>
        ) : (
          <p className="text-sm text-ink-soft">
            Sin cantidad, la lista da por hecho que tienes suficiente.
          </p>
        )}
      </div>
      <TextField
        label="Nota"
        hint="opcional"
        maxLength={500}
        value={note}
        onChange={(event) => setNote(event.target.value)}
      />
      {duplicate && (
        <p role="alert" className="text-danger">
          Ya tienes ese producto con esa unidad en la despensa.
        </p>
      )}
      <FormActions>
        {item && (
          <DeleteButton
            disabled={busy}
            onDelete={() =>
              remove.mutate({ params: { path: { item_id: item.id } } }, { onSuccess: onDone })
            }
          />
        )}
        <Button type="submit" disabled={busy}>
          {item ? 'Guardar' : 'Añadir a la despensa'}
        </Button>
      </FormActions>
    </form>
  )
}
