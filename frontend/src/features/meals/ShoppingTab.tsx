// Compra: what the selected week's menu needs that is not at home, plus whatever else you add.
import { X } from 'lucide-react'
import { useState, type FormEvent } from 'react'

import { $api, type ShoppingLine, type ShoppingList } from '../../api/client'
import { cx } from '../../lib/cx'
import { Button, IconButton } from '../../ui/Button'
import { Empty, LoadError, Loading, Panel, Section } from '../../ui/Page'
import { Tick } from '../../ui/Tick'
import { lineAmount, lineDetails, shoppingProgress } from './shopping'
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
  return (
    <>
      <WeekNav week={week} />
      {list.isPending ? (
        <Loading />
      ) : list.isError ? (
        <LoadError retry={() => void list.refetch()} />
      ) : (
        <List list={list.data} week={week.monday} onOpenMenu={onOpenMenu} />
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
  const check = $api.useMutation('put', '/api/shopping/{week}/checks')
  const toBuy = list.lines.filter((line) => !line.covered)
  const covered = list.lines.filter((line) => line.covered)
  const { bought, total } = shoppingProgress(list)

  return (
    <>
      {list.lines.length === 0 && list.extras.length === 0 && (
        <Empty action={<Button onClick={onOpenMenu}>Ir al menú</Button>}>
          Esta semana todavía no tiene menú. Planifícala en Menú y aquí aparecerá qué comprar.
        </Empty>
      )}
      {total > 0 && (
        <p className="text-ink-soft">
          {bought} de {total} comprado
        </p>
      )}
      {list.lines.length > 0 && (
        <Section title="Por comprar">
          {toBuy.length === 0 ? (
            <p className="text-ink-soft">La despensa cubre todo el menú de esta semana.</p>
          ) : (
            <Panel className="divide-y divide-line">
              {toBuy.map((line) => (
                // A label, so a tap anywhere on the row ticks it.
                <label key={line.key} className="flex cursor-pointer items-center gap-3 px-4 py-3">
                  <Tick
                    checked={line.checked}
                    label={line.name}
                    onChange={(checked) =>
                      check.mutate({ params: { path: { week } }, body: { key: line.key, checked } })
                    }
                  />
                  <span className="min-w-0 flex-1">
                    <span
                      className={cx(
                        'block font-medium',
                        line.checked && 'text-ink-soft line-through',
                      )}
                    >
                      {line.name}
                    </span>
                    <Details line={line} />
                  </span>
                  {lineAmount(line) && (
                    <span
                      className={cx(
                        'font-medium whitespace-nowrap',
                        line.checked && 'text-ink-soft',
                      )}
                    >
                      {lineAmount(line)}
                    </span>
                  )}
                </label>
              ))}
            </Panel>
          )}
        </Section>
      )}
      {covered.length > 0 && (
        <Section title="Ya en casa">
          {/* Listed, not hidden: you can see why something is not on the list. Dimmed and
              without a tick or an amount: there is nothing left to buy. */}
          <Panel className="divide-y divide-line">
            {covered.map((line) => (
              <div key={line.key} className="px-4 py-3">
                <span className="block text-ink-soft">{line.name}</span>
                <Details line={line} />
              </div>
            ))}
          </Panel>
        </Section>
      )}
      <Section title="Otras cosas">
        {list.extras.length > 0 && (
          <Panel className="mb-3 divide-y divide-line">
            {list.extras.map((extra) => (
              <ExtraRow key={extra.id} extra={extra} />
            ))}
          </Panel>
        )}
        <NewExtra week={week} />
      </Section>
    </>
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
  const update = $api.useMutation('put', '/api/shopping/extras/{extra_id}')
  const remove = $api.useMutation('delete', '/api/shopping/extras/{extra_id}')
  const path = { extra_id: extra.id }
  return (
    <div className="flex items-center gap-1 py-1 pr-2 pl-4">
      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 py-2">
        <Tick
          checked={extra.checked}
          label={extra.name}
          onChange={(checked) =>
            update.mutate({ params: { path }, body: { name: extra.name, checked } })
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
