import { useState, type FormEvent } from 'react'

import { $api, type Event } from '../../api/client'
import { today } from '../../lib/dates'
import { Button } from '../../ui/Button'
import { DeleteButton } from '../../ui/DeleteButton'
import { CheckField, FormActions, TextAreaField, TextField } from '../../ui/Field'

type Props = {
  /** The event to edit; omit to create one. */
  event?: Event
  /** Day of a new event. */
  day?: string
  onDone: () => void
}

export function EventForm({ event, day, onDone }: Props) {
  const [title, setTitle] = useState(event?.title ?? '')
  const [startsOn, setStartsOn] = useState(event?.starts_on ?? day ?? today())
  const [endsOn, setEndsOn] = useState(event?.ends_on ?? '')
  const [allDay, setAllDay] = useState(event ? !event.start_time : false)
  const [startTime, setStartTime] = useState(event?.start_time?.slice(0, 5) ?? '')
  const [endTime, setEndTime] = useState(event?.end_time?.slice(0, 5) ?? '')
  const [location, setLocation] = useState(event?.location ?? '')
  const [notes, setNotes] = useState(event?.notes ?? '')
  const create = $api.useMutation('post', '/api/events')
  const update = $api.useMutation('put', '/api/events/{event_id}')
  const remove = $api.useMutation('delete', '/api/events/{event_id}')
  const busy = create.isPending || update.isPending || remove.isPending

  function submit(submitted: FormEvent) {
    submitted.preventDefault()
    const timed = !allDay && startTime !== ''
    const body = {
      title,
      starts_on: startsOn,
      ends_on: endsOn && endsOn > startsOn ? endsOn : null,
      start_time: timed ? startTime : null,
      end_time: timed && endTime ? endTime : null,
      location,
      notes,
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
      <div className="grid grid-cols-2 gap-3">
        <TextField
          label="Día"
          type="date"
          required
          value={startsOn}
          onChange={(changed) => setStartsOn(changed.target.value)}
        />
        <TextField
          label="Hasta"
          hint="si dura varios días"
          type="date"
          min={startsOn}
          value={endsOn}
          onChange={(changed) => setEndsOn(changed.target.value)}
        />
      </div>
      <CheckField
        label="Todo el día"
        checked={allDay}
        onChange={(changed) => setAllDay(changed.target.checked)}
      />
      {!allDay && (
        <div className="grid grid-cols-2 gap-3">
          <TextField
            label="Empieza"
            type="time"
            value={startTime}
            onChange={(changed) => setStartTime(changed.target.value)}
          />
          <TextField
            label="Termina"
            hint="opcional"
            type="time"
            value={endTime}
            onChange={(changed) => setEndTime(changed.target.value)}
          />
        </div>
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
