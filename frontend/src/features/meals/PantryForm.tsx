import { useState, type FormEvent } from 'react'

import { $api, type PantryItem, type ShoppingSection } from '../../api/client'
import { statusOf } from '../../api/errors'
import { parseNumber } from '../../lib/money'
import { Button } from '../../ui/Button'
import { DeleteButton } from '../../ui/DeleteButton'
import { FormActions, SelectField, TextField } from '../../ui/Field'
import { quantityInput } from './amounts'
import { NO_SECTION } from './pantry'
import { nameKey } from './stretch'

type Props = {
  /** The item to edit; omit to add one. */
  item?: PantryItem
  /** The sections of the supermarket, in the order of the route. */
  sections?: readonly ShoppingSection[]
  onDone: () => void
}

export function PantryForm({ item, sections = [], onDone }: Props) {
  const [name, setName] = useState(item?.name ?? '')
  const [quantity, setQuantity] = useState(quantityInput(item?.quantity))
  const [unit, setUnit] = useState(item?.unit ?? '')
  const [note, setNote] = useState(item?.note ?? '')
  // Where the product is filed, which is remembered by its name and not kept in the item: only
  // offered for one that is already there, whose section is known. Until the person chooses,
  // it is the section the item has now, whenever the sections arrive.
  const filed = sections.find((section) => section.id === item?.section_id)?.id ?? null
  const [chosen, setChosen] = useState<number | null>()
  const section = chosen === undefined ? filed : chosen
  const shown = item !== undefined && sections.length > 0
  const [invalid, setInvalid] = useState(false)
  const [duplicate, setDuplicate] = useState(false)
  const create = $api.useMutation('post', '/api/pantry')
  const update = $api.useMutation('put', '/api/pantry/{item_id}')
  const remove = $api.useMutation('delete', '/api/pantry/{item_id}')
  const assign = $api.useMutation('put', '/api/shopping-sections/assignments')
  const busy = create.isPending || update.isPending || remove.isPending || assign.isPending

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
    if (!item) {
      create.mutate({ body }, options)
      return
    }
    // Saved first, then filed: a save that is refused leaves the sections as they were. Filed
    // when the person chose another section, and when the name changed, so that the product
    // stays in the section its form shows (its new name is filed nowhere yet, or elsewhere).
    const renamed = nameKey(body.name) !== nameKey(item.name)
    const file = shown && (renamed ? chosen !== undefined || section !== null : section !== filed)
    update.mutate(
      { params: { path: { item_id: item.id } }, body },
      {
        ...options,
        onSuccess: () => {
          if (!file) onDone()
          // Closed either way: what failed is said by a toast, which an open sheet would hide.
          else
            assign.mutate({ body: { name: body.name, section_id: section } }, { onSettled: onDone })
        },
      },
    )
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
      {shown && (
        <div className="grid gap-1.5">
          <SelectField
            label="Sección"
            value={section ?? ''}
            onChange={(event) =>
              setChosen(event.target.value === '' ? null : Number(event.target.value))
            }
          >
            {sections.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
              </option>
            ))}
            <option value="">{NO_SECTION}</option>
          </SelectField>
          <p className="text-sm text-ink-soft">
            La misma que en la lista de la compra: se recuerda por el nombre del producto.
          </p>
        </div>
      )}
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
