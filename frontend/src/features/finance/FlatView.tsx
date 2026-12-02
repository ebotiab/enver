// Piso: the flat's list (the shared-expenses module, on in Ajustes). Things to do, to agree on
// with the flatmates, and done; each one personal or common. A tick marks one done.
import { Plus } from 'lucide-react'
import { useState } from 'react'

import { $api, type FlatItem } from '../../api/client'
import { Button } from '../../ui/Button'
import { Empty, LoadError, Loading, Panel, Section } from '../../ui/Page'
import { Sheet } from '../../ui/Sheet'
import { Tick } from '../../ui/Tick'
import { flatGroups, scopeLabel } from './flat'
import { FlatItemForm } from './FlatItemForm'

export function FlatView() {
  const items = $api.useQuery('get', '/api/flat-items')
  const update = $api.useMutation('put', '/api/flat-items/{item_id}')
  const [editing, setEditing] = useState<FlatItem | 'new' | null>(null)

  function tick(item: FlatItem, done: boolean) {
    const { id, ...body } = item
    update.mutate({
      params: { path: { item_id: id } },
      body: { ...body, status: done ? 'done' : 'todo' },
    })
  }

  const addButton = (
    <Button onClick={() => setEditing('new')}>
      <Plus className="size-5" aria-hidden />
      Añadir<span className="max-sm:sr-only"> a la lista</span>
    </Button>
  )

  return (
    <>
      <Section title="Lista del piso" action={addButton}>
        {items.isPending ? (
          <Loading />
        ) : items.isLoadingError ? (
          <LoadError retry={() => void items.refetch()} />
        ) : items.data.length === 0 ? (
          <Empty>
            Nada en la lista. Apunta lo que hay que hacer en el piso o lo que tenéis que acordar.
          </Empty>
        ) : (
          flatGroups(items.data).map((group) => (
            <div key={group.status} className="mt-4 first:mt-0">
              <h3 className="mb-1.5 px-1 font-sans text-sm font-medium text-ink-soft">
                {group.heading}
              </h3>
              <Panel className="divide-y divide-line">
                {group.items.map((item) => (
                  <div key={item.id} className="flex items-center gap-3 pl-4">
                    <Tick
                      checked={item.status === 'done'}
                      label={`Hecha: ${item.title}`}
                      disabled={update.isPending}
                      onChange={(done) => tick(item, done)}
                    />
                    <button
                      type="button"
                      onClick={() => setEditing(item)}
                      className="min-h-11 min-w-0 flex-1 py-2.5 pr-4 text-left hover:text-accent"
                    >
                      <span className="block truncate font-medium">{item.title}</span>
                      <span className="block truncate text-sm text-ink-soft">
                        {[scopeLabel(item.scope), item.notes].filter(Boolean).join(' · ')}
                      </span>
                    </button>
                  </div>
                ))}
              </Panel>
            </div>
          ))
        )}
      </Section>
      <Sheet
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? 'Añadir a la lista' : 'Editar'}
      >
        {editing && (
          <FlatItemForm
            item={editing === 'new' ? undefined : editing}
            onDone={() => setEditing(null)}
          />
        )}
      </Sheet>
    </>
  )
}
