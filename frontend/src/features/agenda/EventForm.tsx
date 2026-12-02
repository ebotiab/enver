// An event: a plan or an appointment, on one day or several, maybe repeating. An occurrence of a
// repeating event opens with a choice: change only that day, or the whole series.
import { useState, type FormEvent } from 'react'

import { $api, type Event } from '../../api/client'
import { cx } from '../../lib/cx'
import { today } from '../../lib/dates'
import { Button } from '../../ui/Button'
import { DeleteButton } from '../../ui/DeleteButton'
import { CheckField, FormActions, SelectField, TextAreaField, TextField } from '../../ui/Field'
import { LoadError, Loading } from '../../ui/Page'
import { REPEAT_OPTIONS, repeatLabel, repeatNote, type Repeat } from './repeat'

type Props = {
  /** The event to edit (from a list of days, maybe one occurrence of a series); omit to create. */
  event?: Event
  /** Day of a new event. */
  day?: string
  onDone: () => void
}

export function EventForm({ event, day, onDone }: Props) {
  if (event?.occurs_on) return <OccurrenceOrSeries event={event} onDone={onDone} />
  return <SeriesForm event={event} day={day} onDone={onDone} />
}

// When: the days and times, shared by an event and one occurrence ------------------------------

type When = {
  startsOn: string
  endsOn: string
  allDay: boolean
  startTime: string
  endTime: string
}

function whenOf(event: Event | undefined, day: string): When {
  return {
    startsOn: event?.starts_on ?? day,
    endsOn: event?.ends_on ?? '',
    allDay: event ? !event.start_time : false,
    startTime: event?.start_time?.slice(0, 5) ?? '',
    endTime: event?.end_time?.slice(0, 5) ?? '',
  }
}

/** What the API takes for days and times. */
function whenBody(when: When) {
  const timed = !when.allDay && when.startTime !== ''
  return {
    starts_on: when.startsOn,
    ends_on: when.endsOn && when.endsOn > when.startsOn ? when.endsOn : null,
    start_time: timed ? when.startTime : null,
    end_time: timed && when.endTime ? when.endTime : null,
  }
}

function WhenFields({ when, onChange }: { when: When; onChange: (when: When) => void }) {
  const set = (changes: Partial<When>) => onChange({ ...when, ...changes })
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <TextField
          label="Día"
          type="date"
          required
          value={when.startsOn}
          onChange={(changed) => set({ startsOn: changed.target.value })}
        />
        <TextField
          label="Hasta"
          hint="si dura varios días"
          type="date"
          min={when.startsOn}
          value={when.endsOn}
          onChange={(changed) => set({ endsOn: changed.target.value })}
        />
      </div>
      <CheckField
        label="Todo el día"
        checked={when.allDay}
        onChange={(changed) => set({ allDay: changed.target.checked })}
      />
      {!when.allDay && (
        <div className="grid grid-cols-2 gap-3">
          <TextField
            label="Empieza"
            type="time"
            value={when.startTime}
            onChange={(changed) => set({ startTime: changed.target.value })}
          />
          <TextField
            label="Termina"
            hint="opcional"
            type="time"
            value={when.endTime}
            onChange={(changed) => set({ endTime: changed.target.value })}
          />
        </div>
      )}
    </>
  )
}

// A single event, or a whole series ------------------------------------------------------------

function SeriesForm({ event, day, onDone }: Props) {
  const [title, setTitle] = useState(event?.title ?? '')
  const [when, setWhen] = useState(() => whenOf(event, day ?? today()))
  const [repeat, setRepeat] = useState<Repeat | ''>(event?.repeat ?? '')
  const [until, setUntil] = useState(event?.repeat_until ?? '')
  const [location, setLocation] = useState(event?.location ?? '')
  const [notes, setNotes] = useState(event?.notes ?? '')
  const create = $api.useMutation('post', '/api/events')
  const update = $api.useMutation('put', '/api/events/{event_id}')
  const remove = $api.useMutation('delete', '/api/events/{event_id}')
  const busy = create.isPending || update.isPending || remove.isPending

  function submit(submitted: FormEvent) {
    submitted.preventDefault()
    const body = {
      title,
      ...whenBody(when),
      location,
      notes,
      repeat: repeat || null,
      repeat_until: repeat && until ? until : null,
    }
    if (event) {
      update.mutate({ params: { path: { event_id: event.id } }, body }, { onSuccess: onDone })
    } else create.mutate({ body }, { onSuccess: onDone })
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <TextField
        label="Plan o cita"
        required
        maxLength={200}
        // oxlint-disable-next-line jsx-a11y/no-autofocus -- the sheet opens to type this
        autoFocus={!event}
        value={title}
        onChange={(changed) => setTitle(changed.target.value)}
      />
      <WhenFields when={when} onChange={setWhen} />
      <div className="grid grid-cols-2 gap-3">
        <SelectField
          label="Se repite"
          value={repeat}
          onChange={(changed) => setRepeat(changed.target.value as Repeat | '')}
        >
          <option value="">No</option>
          {REPEAT_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </SelectField>
        {repeat && (
          <TextField
            label="Hasta el"
            hint="opcional"
            type="date"
            min={when.startsOn}
            value={until}
            onChange={(changed) => setUntil(changed.target.value)}
          />
        )}
      </div>
      {repeat && repeatNote(repeat, when.startsOn) && (
        <p className="-mt-2 text-sm text-ink-soft">{repeatNote(repeat, when.startsOn)}</p>
      )}
      <TextField
        label="Lugar"
        hint="opcional"
        maxLength={300}
        value={location}
        onChange={(changed) => setLocation(changed.target.value)}
      />
      <TextAreaField
        label="Notas"
        hint="opcional"
        value={notes}
        onChange={(changed) => setNotes(changed.target.value)}
      />
      <FormActions>
        {event && (
          <DeleteButton
            disabled={busy}
            onDelete={() =>
              remove.mutate({ params: { path: { event_id: event.id } } }, { onSuccess: onDone })
            }
          />
        )}
        <Button type="submit" disabled={busy}>
          {event ? 'Guardar' : 'Añadir a la agenda'}
        </Button>
      </FormActions>
    </form>
  )
}

// One occurrence of a repeating event ----------------------------------------------------------

const SCOPES = [
  { value: 'one', label: 'Solo este día' },
  { value: 'all', label: 'Toda la serie' },
] as const

function OccurrenceOrSeries({ event, onDone }: { event: Event; onDone: () => void }) {
  const [scope, setScope] = useState<'one' | 'all'>('one')
  return (
    <div className="grid gap-4">
      <p className="text-ink-soft">
        <span className="font-medium text-ink">{event.title}</span> se repite{' '}
        {repeatLabel(event.repeat ?? null).toLowerCase()}.
      </p>
      <fieldset className="grid grid-cols-2 gap-1">
        <legend className="sr-only">Qué cambiar</legend>
        {SCOPES.map((option) => (
          <label
            key={option.value}
            className={cx(
              'relative flex min-h-10 cursor-pointer items-center justify-center rounded-xl border px-3 text-center font-medium transition-colors has-focus-visible:outline-2 has-focus-visible:outline-accent',
              scope === option.value
                ? 'border-accent bg-accent-soft text-ink'
                : 'border-line text-ink-soft hover:text-ink',
            )}
          >
            <input
              type="radio"
              name="scope"
              value={option.value}
              checked={scope === option.value}
              onChange={() => setScope(option.value)}
              className="absolute inset-0 cursor-pointer opacity-0"
            />
            {option.label}
          </label>
        ))}
      </fieldset>
      {scope === 'one' ? (
        <OccurrenceForm event={event} onDone={onDone} />
      ) : (
        <WholeSeries id={event.id} onDone={onDone} />
      )}
    </div>
  )
}

/** Move or cancel one day of a series; the other days stay as they are. */
function OccurrenceForm({ event, onDone }: { event: Event; onDone: () => void }) {
  const [when, setWhen] = useState(() => whenOf(event, event.starts_on))
  const move = $api.useMutation('put', '/api/events/{event_id}/occurrences/{day}')
  const cancel = $api.useMutation('delete', '/api/events/{event_id}/occurrences/{day}')
  const busy = move.isPending || cancel.isPending
  const path = { event_id: event.id, day: event.occurs_on ?? event.starts_on }

  function submit(submitted: FormEvent) {
    submitted.preventDefault()
    move.mutate({ params: { path }, body: whenBody(when) }, { onSuccess: onDone })
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <WhenFields when={when} onChange={setWhen} />
      <FormActions>
        <DeleteButton
          disabled={busy}
          onDelete={() => cancel.mutate({ params: { path } }, { onSuccess: onDone })}
        />
        <Button type="submit" disabled={busy}>
          Guardar este día
        </Button>
      </FormActions>
    </form>
  )
}

/** The series as it was saved (its first day, not this occurrence's), to edit all of it. */
function WholeSeries({ id, onDone }: { id: number; onDone: () => void }) {
  const series = $api.useQuery('get', '/api/events/{event_id}', {
    params: { path: { event_id: id } },
  })
  if (series.isPending) return <Loading />
  if (series.isLoadingError) return <LoadError retry={() => void series.refetch()} />
  return <SeriesForm event={series.data} onDone={onDone} />
}
