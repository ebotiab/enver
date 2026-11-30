// Despensa: what is at home, which the shopping list subtracts from what the menu needs.
import { Plus } from 'lucide-react'
import { useState } from 'react'

import { $api, type PantryItem } from '../../api/client'
import { Button } from '../../ui/Button'
import { Empty, LoadError, Loading, Panel } from '../../ui/Page'
import { Sheet } from '../../ui/Sheet'
import { formatAmount } from './amounts'
import { PantryForm } from './PantryForm'

export function PantryTab() {
  const pantry = $api.useQuery('get', '/api/pantry')
  const [editing, setEditing] = useState<PantryItem | 'new' | null>(null)

  if (pantry.isPending) return <Loading />
  if (pantry.isError) return <LoadError retry={() => void pantry.refetch()} />

  return (
    <>
      <p className="mb-4 max-w-prose text-ink-soft">
        La lista de la compra descuenta lo que hay aquí cuando la unidad es la misma.
      </p>
      {pantry.data.length === 0 ? (
        <Empty action={<Button onClick={() => setEditing('new')}>Añadir a la despensa</Button>}>
          Todavía no has apuntado nada de lo que tienes en casa.
        </Empty>
      ) : (
        <>
          <Panel className="divide-y divide-line">
            {pantry.data.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setEditing(item)}
                className="flex w-full items-center gap-3 px-4 py-3 text-left first:rounded-t-2xl last:rounded-b-2xl hover:bg-accent-soft"
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{item.name}</span>
                  {item.note && (
                    <span className="block truncate text-sm text-ink-soft">{item.note}</span>
                  )}
                </span>
                <span className="whitespace-nowrap text-ink-soft">
                  {item.quantity == null ? 'hay' : formatAmount(item.quantity, item.unit)}
                </span>
              </button>
            ))}
          </Panel>
          <Button className="mt-4" onClick={() => setEditing('new')}>
            <Plus className="size-5" aria-hidden />
            Añadir a la despensa
          </Button>
        </>
      )}
      <Sheet
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? 'Añadir a la despensa' : 'Editar producto'}
      >
        {editing && (
          <PantryForm
            item={editing === 'new' ? undefined : editing}
            onDone={() => setEditing(null)}
          />
        )}
      </Sheet>
    </>
  )
}
