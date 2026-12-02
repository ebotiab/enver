// External calendars: other calendars (Google Calendar and the like) whose events the agenda
// shows next to one's own, read through their private iCal address. The address is a secret:
// once saved the API never returns it, so the form only asks for a new one.
import { useState, type FormEvent } from 'react'

import { $api, type ExternalCalendar } from '../../api/client'
import { Button } from '../../ui/Button'
import { DeleteButton } from '../../ui/DeleteButton'
import { FormActions, TextField } from '../../ui/Field'
import { Empty, LoadError, Loading, Panel, Section } from '../../ui/Page'
import { Sheet } from '../../ui/Sheet'

type Editing = ExternalCalendar | 'new' | null

export function ExternalCalendars() {
  const calendars = $api.useQuery('get', '/api/calendars')
  const [editing, setEditing] = useState<Editing>(null)
  const close = () => setEditing(null)

  return (
    <Section
      title="Calendarios externos"
      action={
        <Button variant="outline" onClick={() => setEditing('new')}>
          Añadir calendario
        </Button>
      }
    >
      <p className="mb-3 text-ink-soft">
        Las citas de otro calendario aparecen en la Agenda junto a las tuyas, sin copiarse: se
        cambian donde están. Necesitas su dirección iCal privada.
      </p>
      {calendars.isPending ? (
        <Loading />
      ) : calendars.isLoadingError ? (
        <LoadError retry={() => void calendars.refetch()} />
      ) : calendars.data.length === 0 ? (
        <Empty>Aún no hay calendarios: el del trabajo, el de las clases…</Empty>
      ) : (
        <Panel>
          <ul aria-label="Calendarios externos" className="divide-y divide-line">
            {calendars.data.map((calendar) => (
              <li key={calendar.id}>
                <button
                  type="button"
                  className="grid min-h-12 w-full gap-0.5 px-4 py-2.5 text-left"
                  onClick={() => setEditing(calendar)}
                >
                  <span className="font-medium">{calendar.name}</span>
                  <span className="text-sm text-ink-soft">
                    {calendar.host} ·{' '}
                    {calendar.available ? (
                      'se lee bien'
                    ) : (
                      <span className="text-danger">no se ha podido leer</span>
                    )}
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
        title={editing === 'new' ? 'Nuevo calendario' : 'Calendario'}
      >
        {editing !== null && (
          <CalendarForm
            key={editing === 'new' ? 'new' : editing.id}
            calendar={editing === 'new' ? undefined : editing}
            onDone={close}
          />
        )}
      </Sheet>
    </Section>
  )
}

function CalendarForm({ calendar, onDone }: { calendar?: ExternalCalendar; onDone: () => void }) {
  const [name, setName] = useState(calendar?.name ?? '')
  const [url, setUrl] = useState('')
  const create = $api.useMutation('post', '/api/calendars')
  const update = $api.useMutation('put', '/api/calendars/{calendar_id}')
  const remove = $api.useMutation('delete', '/api/calendars/{calendar_id}')
  const busy = create.isPending || update.isPending || remove.isPending

  function submit(event: FormEvent) {
    event.preventDefault()
    if (calendar)
      update.mutate(
        {
          params: { path: { calendar_id: calendar.id } },
          body: { name, url: url.trim() || null },
        },
        { onSuccess: onDone },
      )
    else create.mutate({ body: { name, url } }, { onSuccess: onDone })
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <TextField
        label="Nombre"
        required
        maxLength={80}
        // oxlint-disable-next-line jsx-a11y/no-autofocus -- the sheet opens to type this
        autoFocus={!calendar}
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <TextField
        label={calendar ? 'Nueva dirección iCal privada' : 'Dirección iCal privada'}
        hint={
          calendar ? 'déjala vacía para conservar la guardada' : 'empieza por https:// o webcal://'
        }
        type="url"
        inputMode="url"
        autoComplete="off"
        spellCheck={false}
        required={!calendar}
        maxLength={2000}
        pattern="([Hh][Tt][Tt][Pp][Ss]|[Ww][Ee][Bb][Cc][Aa][Ll])://.+"
        placeholder={calendar ? `Guardada (${calendar.host})` : 'https://…/basic.ics'}
        value={url}
        onChange={(event) => setUrl(event.target.value)}
      />
      <p className="text-sm text-ink-soft">
        En Google Calendar: Configuración del calendario, «Dirección secreta en formato iCal». Quien
        la tenga puede ver el calendario: aquí se guarda y no se vuelve a mostrar.
      </p>
      <FormActions>
        {calendar && (
          <DeleteButton
            disabled={busy}
            onDelete={() =>
              remove.mutate(
                { params: { path: { calendar_id: calendar.id } } },
                { onSuccess: onDone },
              )
            }
          />
        )}
        <Button type="submit" disabled={busy}>
          {calendar ? 'Guardar' : 'Añadir calendario'}
        </Button>
      </FormActions>
    </form>
  )
}
