// The living pantry's two offers: add what was just bought, take what was just cooked. Each is
// only an offer: the pantry changes when the person accepts, never by ticking or marking alone.
import { useState, type FormEvent } from 'react'

import { $api, type PantryUseLine, type ShoppingLine } from '../../api/client'
import { parseNumber } from '../../lib/money'
import { Button } from '../../ui/Button'
import { FormActions, TextField } from '../../ui/Field'
import { LoadError, Loading, Panel } from '../../ui/Page'
import { toast } from '../../ui/toast'
import { quantityInput } from './amounts'
import { boughtAmount, takenDetail } from './pantry'

/** After ticking a line of the list: add what was bought, in the line's own unit. */
export function RestockOffer({ line, onDone }: { line: ShoppingLine; onDone: () => void }) {
  const suggested = boughtAmount(line)
  const [quantity, setQuantity] = useState(quantityInput(suggested))
  const [invalid, setInvalid] = useState(false)
  const restock = $api.useMutation('post', '/api/pantry/restock')

  function submit(event: FormEvent) {
    event.preventDefault()
    const amount = suggested === null ? null : parseNumber(quantity)
    // What the API takes: more than nothing, at most a million.
    if (suggested !== null && (amount === null || amount <= 0 || amount > 1_000_000)) {
      setInvalid(true)
      return
    }
    restock.mutate(
      { body: { name: line.name, unit: line.unit, quantity: amount } },
      {
        onSuccess: () => {
          toast(`${line.name}, en la despensa.`)
          onDone()
        },
      },
    )
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      {suggested === null ? (
        <p className="text-ink-soft">
          Se apuntará que hay {line.name.toLowerCase()}, sin cantidad: la lista no dice cuánto.
        </p>
      ) : (
        <div className="grid gap-1.5">
          <div className="flex items-end gap-2">
            <div className="max-w-36">
              <TextField
                label="Cantidad comprada"
                inputMode="decimal"
                required
                aria-invalid={invalid}
                value={quantity}
                onChange={(event) => {
                  setQuantity(event.target.value)
                  setInvalid(false)
                }}
              />
            </div>
            {/* The line's unit, fixed: a different one would be another item, never converted. */}
            {line.unit && <span className="pb-3 text-ink-soft">{line.unit}</span>}
          </div>
          {invalid && (
            <p role="alert" className="text-sm text-danger">
              Escribe un número mayor que cero, como 1 o 1,5.
            </p>
          )}
          <p className="text-sm text-ink-soft">
            Se suma a lo que ya hay {line.unit ? `en ${line.unit}` : 'sin unidad'}; nunca a otra
            unidad.
          </p>
        </div>
      )}
      <FormActions>
        <Button variant="outline" onClick={onDone}>
          Ahora no
        </Button>
        <Button type="submit" disabled={restock.isPending}>
          Sumar a la despensa
        </Button>
      </FormActions>
    </form>
  )
}

/** After marking meals prepared: take their ingredients from the pantry, in the same unit. */
export function PantryUseOffer({ mealIds, onDone }: { mealIds: number[]; onDone: () => void }) {
  const offer = $api.useQuery('get', '/api/pantry/use', {
    params: { query: { meal_id: mealIds } },
  })
  const use = $api.useMutation('post', '/api/pantry/use')

  if (offer.isPending) return <Loading />
  if (offer.isLoadingError) return <LoadError retry={() => void offer.refetch()} />

  const used = offer.data.uses.filter((line) => line.status === 'used')
  const untouched = offer.data.uses.filter((line) => line.status !== 'used')

  function accept() {
    use.mutate(
      { body: { meal_ids: mealIds } },
      {
        onSuccess: () => {
          toast('Despensa actualizada.')
          onDone()
        },
      },
    )
  }

  return (
    <div className="grid gap-4">
      {used.length === 0 ? (
        <p className="text-ink-soft">
          Nada que descontar: ningún ingrediente está en la despensa con la misma unidad.
        </p>
      ) : (
        <UseList title="Se descuenta" lines={used} />
      )}
      {untouched.length > 0 && <UseList title="No se toca" lines={untouched} />}
      <FormActions>
        {used.length === 0 ? (
          <Button onClick={onDone}>Cerrar</Button>
        ) : (
          <>
            <Button variant="outline" onClick={onDone}>
              Ahora no
            </Button>
            <Button disabled={use.isPending} onClick={accept}>
              Descontar
            </Button>
          </>
        )}
      </FormActions>
    </div>
  )
}

function UseList({ title, lines }: { title: string; lines: PantryUseLine[] }) {
  return (
    <section aria-label={title} className="grid gap-1.5">
      <h3 className="px-1 font-sans text-sm font-medium text-ink-soft">{title}</h3>
      <Panel>
        <ul className="divide-y divide-line">
          {lines.map((line) => (
            <li key={`${line.name}|${line.unit}`} className="px-4 py-3">
              <span className="block font-medium">{line.name}</span>
              <span className="block text-sm text-ink-soft">{takenDetail(line)}</span>
            </li>
          ))}
        </ul>
      </Panel>
    </section>
  )
}
