// Context notes: longer texts for the assistants that act on the account, one per subject.
// The list shows titles only; the text is loaded when a note is opened.
import { useState, type FormEvent } from 'react'

import { $api, type Note, type NoteSummary } from '../../api/client'
import { useProfile } from '../../app/session'
import { formatMoment } from '../../lib/dates'
import { Button } from '../../ui/Button'
import { DeleteButton } from '../../ui/DeleteButton'
import { FormActions, TextAreaField, TextField } from '../../ui/Field'
import { Empty, LoadError, Loading, Panel, Section } from '../../ui/Page'
import { Sheet } from '../../ui/Sheet'
import { SLUG_PATTERN, slugify } from './slug'

type Editing = { slug: string } | 'new' | null

export function ContextNotes() {
  const notes = $api.useQuery('get', '/api/notes')
  const timeZone = useProfile().data?.timezone
  const [editing, setEditing] = useState<Editing>(null)
  const close = () => setEditing(null)

  return (
    <Section
      title="Notas de contexto"
      action={
        <Button variant="outline" onClick={() => setEditing('new')}>
          Nueva nota
        </Button>
      }
    >
      <p className="mb-3 text-ink-soft">
        Textos más largos para los asistentes que usan tu cuenta, uno por tema. Un asistente ve la
        lista y lee la nota que necesita.
      </p>
      {notes.isPending ? (
        <Loading />
      ) : notes.isLoadingError ? (
        <LoadError retry={() => void notes.refetch()} />
      ) : notes.data.length === 0 ? (
        <Empty>Aún no hay notas: cómo trabajas, tu situación, un plan…</Empty>
      ) : (
        <Panel>
          <ul aria-label="Notas" className="divide-y divide-line">
            {notes.data.map((note: NoteSummary) => (
              <li key={note.slug}>
                <button
                  type="button"
                  className="grid min-h-12 w-full gap-0.5 px-4 py-2.5 text-left"
                  onClick={() => setEditing({ slug: note.slug })}
                >
                  <span className="font-medium">{note.title}</span>
                  <span className="text-sm text-ink-soft">
                    {note.slug} · {formatMoment(note.updated_at, timeZone)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      <Sheet
        open={editing !== null}
        onClose={close}
        title={editing === 'new' ? 'Nueva nota' : 'Nota'}
      >
        {editing === 'new' && <NoteForm onDone={close} />}
        {editing !== null && editing !== 'new' && (
          <LoadedNote key={editing.slug} slug={editing.slug} onDone={close} />
        )}
      </Sheet>
    </Section>
  )
}

function LoadedNote({ slug, onDone }: { slug: string; onDone: () => void }) {
  const note = $api.useQuery('get', '/api/notes/{slug}', { params: { path: { slug } } })
  if (note.isPending) return <Loading />
  if (note.isLoadingError) return <LoadError retry={() => void note.refetch()} />
  return <NoteForm note={note.data} onDone={onDone} />
}

function NoteForm({ note, onDone }: { note?: Note; onDone: () => void }) {
  const [title, setTitle] = useState(note?.title ?? '')
  const [slug, setSlug] = useState(note?.slug ?? '')
  // A new note's slug follows its title until it is typed by hand.
  const [slugTouched, setSlugTouched] = useState(note !== undefined)
  const [body, setBody] = useState(note?.body ?? '')
  const create = $api.useMutation('post', '/api/notes')
  const update = $api.useMutation('put', '/api/notes/{slug}')
  const remove = $api.useMutation('delete', '/api/notes/{slug}')
  const busy = create.isPending || update.isPending || remove.isPending

  function submit(event: FormEvent) {
    event.preventDefault()
    const sent = { slug, title, body }
    if (note)
      update.mutate({ params: { path: { slug: note.slug } }, body: sent }, { onSuccess: onDone })
    else create.mutate({ body: sent }, { onSuccess: onDone })
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <TextField
        label="Título"
        required
        maxLength={200}
        // oxlint-disable-next-line jsx-a11y/no-autofocus -- the sheet opens to type this
        autoFocus={!note}
        value={title}
        onChange={(event) => {
          setTitle(event.target.value)
          if (!slugTouched) setSlug(slugify(event.target.value))
        }}
      />
      <TextField
        label="Identificador"
        hint="minúsculas, números y guiones"
        required
        maxLength={80}
        pattern={SLUG_PATTERN}
        value={slug}
        onChange={(event) => {
          setSlugTouched(true)
          setSlug(event.target.value)
        }}
      />
      <TextAreaField
        label="Texto"
        hint="Markdown"
        rows={12}
        maxLength={100000}
        className="font-mono text-sm"
        value={body}
        onChange={(event) => setBody(event.target.value)}
      />
      <FormActions>
        {note && (
          <DeleteButton
            disabled={busy}
            onDelete={() =>
              remove.mutate({ params: { path: { slug: note.slug } } }, { onSuccess: onDone })
            }
          />
        )}
        <Button type="submit" disabled={busy}>
          {note ? 'Guardar' : 'Añadir nota'}
        </Button>
      </FormActions>
    </form>
  )
}
