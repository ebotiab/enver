// Revisar despensa: go over what is at home in one go, fix the amounts, drop what ran out. It is
// saved all at once, with the day of the review.
import { useState, type FormEvent } from 'react'

import { $api, type PantryItem } from '../../api/client'
import { parseNumber } from '../../lib/money'
import { Button } from '../../ui/Button'
import { FormActions } from '../../ui/Field'
import { Panel } from '../../ui/Page'
import { toast } from '../../ui/toast'
import { quantityInput } from './amounts'

type Props = { items: PantryItem[]; onDone: () => void }

export function PantryReview({ items, onDone }: Props) {
  const [quantities, setQuantities] = useState<Record<number, string>>(() =>
    Object.fromEntries(items.map((item) => [item.id, quantityInput(item.quantity)])),
  )
  const [gone, setGone] = useState<Set<number>>(() => new Set())
  const [invalid, setInvalid] = useState<number | null>(null)
  const save = $api.useMutation('put', '/api/pantry/review')

  function toggleGone(id: number) {
    setGone((current) => {
      const next = new Set(current)
      if (!next.delete(id)) next.add(id)
      return next
    })
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    const kept: { id: number; quantity: number | null }[] = []
    for (const item of items) {
      if (gone.has(item.id)) continue
      const text = quantities[item.id] ?? ''
      // Empty means "there is some", as in the pantry's own form.
      const quantity = text.trim() === '' ? null : parseNumber(text)
      if (text.trim() !== '' && (quantity === null || quantity < 0 || quantity > 1_000_000)) {
        setInvalid(item.id)
        return
      }
      kept.push({ id: item.id, quantity })
    }
    save.mutate(
      { body: { items: kept, removed: [...gone] } },
      {
        onSuccess: () => {
          toast('Despensa revisada.')
          onDone()
        },
      },
    )
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <p className="text-ink-soft">
        Corrige lo que no cuadre y marca lo que se ha acabado. Una cantidad vacía es «hay».
      </p>
      <Panel className="divide-y divide-line">
        {items.map((item) => {
          const removed = gone.has(item.id)
          return (
            <div key={item.id} className="grid gap-2 px-4 py-3">
              <span className={removed ? 'font-medium text-ink-soft line-through' : 'font-medium'}>
                {item.name}
              </span>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <span className="flex items-center gap-2">
                  <input
                    aria-label={`Cantidad de ${item.name}`}
                    aria-invalid={invalid === item.id}
                    inputMode="decimal"
                    placeholder="hay"
                    disabled={removed}
                    value={quantities[item.id] ?? ''}
                    onChange={(event) => {
                      setQuantities({ ...quantities, [item.id]: event.target.value })
                      setInvalid(null)
                    }}
                    className="min-h-10 w-24 rounded-xl border border-line bg-surface px-3 py-2 placeholder:text-ink-faint focus:border-accent disabled:opacity-50"
                  />
                  {item.unit && <span className="text-ink-soft">{item.unit}</span>}
                </span>
                <label className="ml-auto flex min-h-10 cursor-pointer items-center gap-2 text-ink-soft">
                  <input
                    type="checkbox"
                    aria-label={`${item.name}: se ha acabado`}
                    className="size-5 accent-(--accent)"
                    checked={removed}
                    onChange={() => toggleGone(item.id)}
                  />
                  Se ha acabado
                </label>
              </div>
              {invalid === item.id && (
                <p role="alert" className="text-sm text-danger">
                  Escribe un número, como 1 o 1,5, o déjalo vacío.
                </p>
              )}
            </div>
          )
        })}
      </Panel>
      <FormActions>
        <Button type="submit" disabled={save.isPending}>
          Guardar revisión
        </Button>
      </FormActions>
    </form>
  )
}
