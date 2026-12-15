// Despensa: what is at home, which the shopping list subtracts from what the menu needs. Listed
// under the sections of the supermarket, as the shopping list is, and narrowed by a search.
import { ClipboardCheck, Plus } from 'lucide-react'
import { useId, useState } from 'react'

import { $api, type PantryItem } from '../../api/client'
import { Button } from '../../ui/Button'
import { Empty, LoadError, Loading, Panel } from '../../ui/Page'
import { Sheet } from '../../ui/Sheet'
import { formatAmount } from './amounts'
import { PantryForm } from './PantryForm'
import { groupPantry, reviewedText, type PantryGroup } from './pantry'
import { PantryReview } from './PantryReview'

export function PantryTab() {
  const pantry = $api.useQuery('get', '/api/pantry')
  const review = $api.useQuery('get', '/api/pantry/review')
  // Until the sections come (or if they do not), everything is listed under none.
  const sections = $api.useQuery('get', '/api/shopping-sections').data ?? []
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<PantryItem | 'new' | null>(null)
  const [reviewing, setReviewing] = useState(false)

  if (pantry.isPending) return <Loading />
  if (pantry.isLoadingError) return <LoadError retry={() => void pantry.refetch()} />

  const groups = groupPantry(pantry.data, sections, search)

  return (
    <>
      <p className="mb-4 max-w-prose text-ink-soft">
        La lista de la compra descuenta lo que hay aquí cuando la unidad es la misma.
      </p>
      {pantry.data.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          {/* Nothing to say until it loads: a wrong "never" would be worse than a moment's blank. */}
          <p className="text-ink-soft">{review.data && reviewedText(review.data.reviewed_at)}</p>
          <Button variant="outline" onClick={() => setReviewing(true)}>
            <ClipboardCheck className="size-5" aria-hidden />
            Revisar despensa
          </Button>
        </div>
      )}
      {pantry.data.length === 0 ? (
        <Empty action={<Button onClick={() => setEditing('new')}>Añadir a la despensa</Button>}>
          Todavía no has apuntado nada de lo que tienes en casa.
        </Empty>
      ) : (
        <>
          <div className="mb-4 flex gap-2">
            <input
              type="search"
              aria-label="Buscar en la despensa"
              placeholder="Buscar producto…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 py-2.5 placeholder:text-ink-faint focus:border-accent"
            />
            {/* Short on a phone, so that the search beside it has room for what it says. */}
            <Button aria-label="Añadir a la despensa" onClick={() => setEditing('new')}>
              <Plus className="size-5" aria-hidden />
              <span className="sm:hidden">Añadir</span>
              <span className="hidden sm:inline">Añadir a la despensa</span>
            </Button>
          </div>
          {groups.length === 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <output className="text-ink-soft">Ningún producto coincide con lo que buscas.</output>
              <Button variant="outline" onClick={() => setSearch('')}>
                Quitar búsqueda
              </Button>
            </div>
          )}
          {groups.map((group) => (
            <Group key={group.id ?? 'none'} group={group} onEdit={setEditing} />
          ))}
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
            sections={sections}
            onDone={() => setEditing(null)}
          />
        )}
      </Sheet>
      <Sheet open={reviewing} onClose={() => setReviewing(false)} title="Revisar despensa">
        {reviewing && <PantryReview items={pantry.data} onDone={() => setReviewing(false)} />}
      </Sheet>
    </>
  )
}

/** A section of the supermarket and what there is of it at home. */
function Group({ group, onEdit }: { group: PantryGroup; onEdit: (item: PantryItem) => void }) {
  const heading = useId()
  return (
    <section aria-labelledby={heading} className="mt-4 first:mt-0">
      <h2 id={heading} className="mb-1.5 px-1 font-sans text-sm font-medium text-ink-soft">
        {group.name}
      </h2>
      <Panel className="divide-y divide-line">
        {group.items.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onEdit(item)}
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
    </section>
  )
}
