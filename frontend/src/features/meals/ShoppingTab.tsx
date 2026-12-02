// Compra: what the selected week's menu needs that is not at home, by section of the
// supermarket in the order of your route, plus whatever else you add.
import { ChevronRight, Share2, Tag, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'

import { $api, type ShoppingLine, type ShoppingList } from '../../api/client'
import { cx } from '../../lib/cx'
import { formatWeek } from '../../lib/dates'
import { send, usePending } from '../../offline/outbox'
import { overlayShopping } from '../../offline/overlay'
import { Button, IconButton } from '../../ui/Button'
import { Meter } from '../../ui/Meter'
import { Empty, LoadError, Loading, Panel, Section } from '../../ui/Page'
import { Sheet } from '../../ui/Sheet'
import { Tick } from '../../ui/Tick'
import { toast } from '../../ui/toast'
import { RestockOffer } from './PantryOffers'
import { SectionPicker } from './SectionPicker'
import { SectionsSheet } from './SectionsSheet'
import { lineAmount, lineDetails, sectionRows, shareText, shoppingProgress } from './shopping'
import type { Week } from './useWeek'
import { WeekNav } from './WeekNav'

type Extra = ShoppingList['extras'][number]

type Props = {
  week: Week
  /** Goes to the menu, where the list comes from. */
  onOpenMenu: () => void
}

export function ShoppingTab({ week, onOpenMenu }: Props) {
  const list = $api.useQuery('get', '/api/shopping/{week}', {
    params: { path: { week: week.monday } },
  })
  const pending = usePending()
  return (
    <>
      <WeekNav week={week} />
      {list.isPending ? (
        <Loading />
      ) : list.isLoadingError ? (
        <LoadError retry={() => void list.refetch()} />
      ) : (
        // With the ticks that wait to be sent on top.
        <List
          list={overlayShopping(list.data, pending)}
          week={week.monday}
          onOpenMenu={onOpenMenu}
        />
      )}
    </>
  )
}

function List({
  list,
  week,
  onOpenMenu,
}: {
  list: ShoppingList
  week: string
  onOpenMenu: () => void
}) {
  const toBuy = list.lines.filter((line) => !line.covered)
  const covered = list.lines.filter((line) => line.covered)
  const others = list.extras.filter((extra) => extra.section_id === null)
  const progress = shoppingProgress(list)
  const [filing, setFiling] = useState<ShoppingLine | null>(null)
  // The line just ticked as bought: offered to the pantry, never added without a yes.
  const [bought, setBought] = useState<ShoppingLine | null>(null)
  const [editingSections, setEditingSections] = useState(false)

  async function share() {
    const text = shareText(list, `Lista de la compra (${formatWeek(week).toLowerCase()})`)
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: 'Lista de la compra', text })
      } catch (error) {
        // Closing the share sheet is not a failure.
        if (!(error instanceof DOMException && error.name === 'AbortError')) {
          toast('No se ha podido compartir la lista.')
        }
      }
      return
    }
    try {
      await navigator.clipboard.writeText(text)
      toast('Lista copiada. Pégala donde quieras.')
    } catch {
      toast('No se ha podido copiar la lista.')
    }
  }

  return (
    <>
      {list.lines.length === 0 && list.extras.length === 0 && (
        <Empty action={<Button onClick={onOpenMenu}>Ir al menú</Button>}>
          Esta semana todavía no tiene menú. Planifícala en Menú y aquí aparecerá qué comprar.
        </Empty>
      )}
      {progress.total > 0 && (
        <div className="grid gap-2">
          <div className="flex items-center justify-between gap-3">
            <p className="text-ink-soft">
              {progress.bought} de {progress.total} comprado
            </p>
            <Button variant="outline" onClick={() => void share()}>
              <Share2 className="size-5" aria-hidden />
              Compartir lista
            </Button>
          </div>
          {/* What the pantry covers is not bought, so it does not count. */}
          <Meter value={progress.bought} max={progress.total} label="Comprado de la lista" />
        </div>
      )}
      {(list.lines.length > 0 || list.groups.length > 0) && (
        <Section
          title="Por comprar"
          action={
            <Button variant="outline" onClick={() => setEditingSections(true)}>
              Secciones
            </Button>
          }
        >
          {toBuy.length === 0 && list.groups.length === 0 ? (
            <p className="text-ink-soft">La despensa cubre todo el menú de esta semana.</p>
          ) : (
            // By section, in the order of the route; what has no section yet comes last. Within
            // a section, what is bought goes to the end.
            list.groups.map((group) => (
              <div key={group.section_id ?? 'none'} className="mt-4 first:mt-0">
                <h3 className="mb-1.5 px-1 font-sans text-sm font-medium text-ink-soft">
                  {group.name}
                </h3>
                <Panel className="divide-y divide-line">
                  {sectionRows(group).map((row) =>
                    row.kind === 'line' ? (
                      <LineRow
                        key={row.line.key}
                        line={row.line}
                        week={week}
                        section={group.name}
                        onFile={() => setFiling(row.line)}
                        onBought={() => setBought(row.line)}
                      />
                    ) : (
                      <ExtraRow key={`extra-${row.extra.id}`} extra={row.extra} />
                    ),
                  )}
                </Panel>
              </div>
            ))
          )}
        </Section>
      )}
      {covered.length > 0 && (
        <Section title="Ya en casa">
          {/* Folded: listed, not hidden, so you can see why something is not on the list. Dimmed
              and without a tick or an amount: there is nothing left to buy. */}
          <details className="group">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl px-1 text-ink-soft hover:text-ink">
              <ChevronRight
                className="size-5 transition-transform group-open:rotate-90"
                aria-hidden
              />
              {covered.length === 1 ? '1 cosa' : `${covered.length} cosas`} que ya tienes
            </summary>
            <Panel className="mt-2 divide-y divide-line">
              {covered.map((line) => (
                <div key={line.key} className="px-4 py-3">
                  <span className="block text-ink-soft">{line.name}</span>
                  <Details line={line} />
                </div>
              ))}
            </Panel>
          </details>
        </Section>
      )}
      <Section title="Otras cosas">
        {others.length > 0 && (
          <Panel className="mb-3 divide-y divide-line">
            {others.map((extra) => (
              <ExtraRow key={extra.id} extra={extra} />
            ))}
          </Panel>
        )}
        <NewExtra week={week} />
      </Section>
      <Sheet
        open={filing !== null}
        onClose={() => setFiling(null)}
        title={filing ? `Sección de ${filing.name}` : 'Sección'}
      >
        {filing && (
          <SectionPicker
            name={filing.name}
            current={filing.section_id}
            sections={list.sections}
            onDone={() => setFiling(null)}
          />
        )}
      </Sheet>
      <Sheet open={bought !== null} onClose={() => setBought(null)} title="¿Sumar a la despensa?">
        {bought && (
          <>
            <p className="mb-4 font-medium">{bought.name}</p>
            <RestockOffer line={bought} onDone={() => setBought(null)} />
          </>
        )}
      </Sheet>
      <Sheet
        open={editingSections}
        onClose={() => setEditingSections(false)}
        title="Secciones del súper"
      >
        <SectionsSheet sections={list.sections} />
      </Sheet>
    </>
  )
}

/** A line of the menu: tick it when bought, or file it under a section. */
function LineRow({
  line,
  week,
  section,
  onFile,
  onBought,
}: {
  line: ShoppingLine
  week: string
  section: string
  onFile: () => void
  /** Ticked as bought: the list offers it to the pantry. Unticking offers nothing. */
  onBought: () => void
}) {
  return (
    <div className="flex items-center gap-1 pr-2">
      {/* A label, so a tap anywhere on the row ticks it. */}
      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 py-3 pl-4">
        <Tick
          checked={line.checked}
          label={line.name}
          onChange={(checked) =>
            // The pantry is offered only when the tick was taken at once: one that waits for a
            // connection offers nothing, then or later (adding cannot be repeated without harm).
            void send({ kind: 'line', week, key: line.key, checked }, line.name).then(
              (sent) => sent === 'sent' && checked && onBought(),
            )
          }
        />
        <span className="min-w-0 flex-1">
          <span className={cx('block font-medium', line.checked && 'text-ink-soft line-through')}>
            {line.name}
          </span>
          <Details line={line} />
        </span>
        {lineAmount(line) && (
          <span className={cx('font-medium whitespace-nowrap', line.checked && 'text-ink-soft')}>
            {lineAmount(line)}
          </span>
        )}
      </label>
      <IconButton label={`Sección de ${line.name}: ${section}`} onClick={onFile}>
        <Tag className="size-5" aria-hidden />
      </IconButton>
    </div>
  )
}

/** The muted sentences under a line's name: who needs it and what the pantry has. */
function Details({ line }: { line: ShoppingLine }) {
  return lineDetails(line).map((detail) => (
    <span key={detail} className="block text-sm text-ink-soft">
      {detail}
    </span>
  ))
}

function ExtraRow({ extra }: { extra: Extra }) {
  const remove = $api.useMutation('delete', '/api/shopping/extras/{extra_id}')
  const path = { extra_id: extra.id }
  return (
    <div className="flex items-center gap-1 py-1 pr-2 pl-4">
      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 py-2">
        <Tick
          checked={extra.checked}
          label={extra.name}
          onChange={(checked) =>
            void send({ kind: 'extra', extraId: extra.id, name: extra.name, checked }, extra.name)
          }
        />
        <span className={cx('min-w-0 font-medium', extra.checked && 'text-ink-soft line-through')}>
          {extra.name}
        </span>
      </label>
      <IconButton
        label={`Quitar ${extra.name}`}
        disabled={remove.isPending}
        onClick={() => remove.mutate({ params: { path } })}
      >
        <X className="size-5" aria-hidden />
      </IconButton>
    </div>
  )
}

/** Type what else to buy and press Enter. */
function NewExtra({ week }: { week: string }) {
  const [name, setName] = useState('')
  const create = $api.useMutation('post', '/api/shopping/{week}/extras')

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!name.trim()) return
    create.mutate(
      { params: { path: { week } }, body: { name: name.trim(), checked: false } },
      { onSuccess: () => setName('') },
    )
  }

  return (
    <form onSubmit={submit} className="flex gap-2">
      <input
        aria-label="Otra cosa que comprar"
        placeholder="Papel de cocina, pilas…"
        maxLength={160}
        value={name}
        onChange={(event) => setName(event.target.value)}
        className="min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 py-2.5 placeholder:text-ink-faint focus:border-accent"
      />
      <Button type="submit" disabled={create.isPending || !name.trim()}>
        Añadir
      </Button>
    </form>
  )
}
