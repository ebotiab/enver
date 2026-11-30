// The sections of the supermarket, in the order of your route: rename, move, delete and add.
// Deleting one takes nothing off the list: what was in it goes to «Sin sección».
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'

import { $api, type ShoppingSection } from '../../api/client'
import { Button, IconButton } from '../../ui/Button'
import { moveSection } from './sections'

const INPUT =
  'min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 py-2.5 placeholder:text-ink-faint focus:border-accent'

export function SectionsSheet({ sections }: { sections: readonly ShoppingSection[] }) {
  const reorder = $api.useMutation('put', '/api/shopping-sections/order')
  const ids = sections.map((section) => section.id)

  function move(id: number, step: -1 | 1) {
    reorder.mutate({ body: { ids: moveSection(ids, id, step) } })
  }

  return (
    <div className="grid gap-4">
      <p className="text-ink-soft">
        En el orden en que recorres el súper. Borrar una sección no quita nada de la lista: lo que
        tenía pasa a «Sin sección».
      </p>
      {sections.length > 0 && (
        <ol className="grid gap-2">
          {sections.map((section, index) => (
            <SectionRow
              key={`${section.id}-${section.name}`}
              section={section}
              first={index === 0}
              last={index === sections.length - 1}
              moving={reorder.isPending}
              onMove={(step) => move(section.id, step)}
            />
          ))}
        </ol>
      )}
      <NewSection />
    </div>
  )
}

function SectionRow({
  section,
  first,
  last,
  moving,
  onMove,
}: {
  section: ShoppingSection
  first: boolean
  last: boolean
  moving: boolean
  onMove: (step: -1 | 1) => void
}) {
  const [name, setName] = useState(section.name)
  // Deleting takes two taps: it forgets what was filed under the section.
  const [asking, setAsking] = useState(false)
  useEffect(() => {
    if (!asking) return
    const timer = setTimeout(() => setAsking(false), 4000)
    return () => clearTimeout(timer)
  }, [asking])
  const rename = $api.useMutation('put', '/api/shopping-sections/{section_id}')
  const remove = $api.useMutation('delete', '/api/shopping-sections/{section_id}')
  const path = { section_id: section.id }

  function save() {
    const next = name.trim()
    if (!next || next === section.name) {
      setName(section.name)
      return
    }
    rename.mutate(
      { params: { path }, body: { name: next } },
      { onError: () => setName(section.name) },
    )
  }

  return (
    <li className="flex items-center gap-1">
      <input
        aria-label={`Nombre de la sección ${section.name}`}
        maxLength={60}
        value={name}
        onChange={(event) => setName(event.target.value)}
        onBlur={save}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur()
        }}
        className={INPUT}
      />
      <IconButton
        label={`Subir ${section.name}`}
        disabled={first || moving}
        onClick={() => onMove(-1)}
      >
        <ArrowUp className="size-5" aria-hidden />
      </IconButton>
      <IconButton
        label={`Bajar ${section.name}`}
        disabled={last || moving}
        onClick={() => onMove(1)}
      >
        <ArrowDown className="size-5" aria-hidden />
      </IconButton>
      {asking ? (
        <Button
          variant="danger"
          disabled={remove.isPending}
          onClick={() => remove.mutate({ params: { path } })}
        >
          Sí, borrar
        </Button>
      ) : (
        <IconButton label={`Borrar ${section.name}`} onClick={() => setAsking(true)}>
          <Trash2 className="size-5" aria-hidden />
        </IconButton>
      )}
    </li>
  )
}

/** Type a new section's name and press Enter: it goes at the end of the route. */
function NewSection() {
  const [name, setName] = useState('')
  const create = $api.useMutation('post', '/api/shopping-sections')

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!name.trim()) return
    create.mutate({ body: { name: name.trim() } }, { onSuccess: () => setName('') })
  }

  return (
    <form onSubmit={submit} className="flex gap-2">
      <input
        aria-label="Nueva sección"
        placeholder="Mercado, herbolario…"
        maxLength={60}
        value={name}
        onChange={(event) => setName(event.target.value)}
        className={INPUT}
      />
      <Button type="submit" disabled={create.isPending || !name.trim()}>
        Añadir
      </Button>
    </form>
  )
}
