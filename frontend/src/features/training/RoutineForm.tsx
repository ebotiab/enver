import { useState, type FormEvent } from 'react'

import { $api, type Routine } from '../../api/client'
import { Button } from '../../ui/Button'
import { DeleteButton } from '../../ui/DeleteButton'
import { CheckField, FormActions, TextAreaField, TextField } from '../../ui/Field'
import { ExerciseEditor } from './ExerciseEditor'
import { fromDraft, toDraft, WEEKDAYS } from './routine'

type Props = {
  /** The routine to edit; omit to create one. */
  routine?: Routine
  /** Where a new routine goes: after the existing ones. */
  position: number
  onDone: () => void
}

/** A routine with its exercises. Saving sends all of it: the API replaces the whole routine. */
export function RoutineForm({ routine, position, onDone }: Props) {
  const [name, setName] = useState(routine?.name ?? '')
  const [weekdays, setWeekdays] = useState<number[]>(routine?.weekdays ?? [])
  const [minutes, setMinutes] = useState(String(routine?.target_minutes ?? ''))
  const [paused, setPaused] = useState(routine?.paused ?? false)
  const [pauseNote, setPauseNote] = useState(routine?.pause_note ?? '')
  const [notes, setNotes] = useState(routine?.notes ?? '')
  const [exercises, setExercises] = useState(() => (routine?.exercises ?? []).map(toDraft))
  const create = $api.useMutation('post', '/api/routines')
  const update = $api.useMutation('put', '/api/routines/{routine_id}')
  const remove = $api.useMutation('delete', '/api/routines/{routine_id}')
  const busy = create.isPending || update.isPending || remove.isPending

  function toggleWeekday(value: number, planned: boolean) {
    setWeekdays((current) => {
      const others = current.filter((weekday) => weekday !== value)
      return planned ? [...others, value].sort((a, b) => a - b) : others
    })
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    const body = {
      name,
      notes,
      weekdays,
      target_minutes: minutes === '' ? null : Number(minutes),
      paused,
      // The note explains a pause: without one there is nothing to explain.
      pause_note: paused ? pauseNote : '',
      position: routine?.position ?? position,
      exercises: exercises.map(fromDraft),
    }
    if (routine) {
      update.mutate({ params: { path: { routine_id: routine.id } }, body }, { onSuccess: onDone })
    } else create.mutate({ body }, { onSuccess: onDone })
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <TextField
        label="Rutina"
        required
        maxLength={120}
        placeholder="Fuerza, rodilla, movilidad…"
        // oxlint-disable-next-line jsx-a11y/no-autofocus -- the sheet opens to type this
        autoFocus={!routine}
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium text-ink-soft">Días</legend>
        <div className="flex flex-wrap gap-1.5">
          {WEEKDAYS.map((weekday) => (
            // A native checkbox drawn as a chip: the letter is what you see, the name what is read.
            <span key={weekday.value} className="relative inline-flex size-10">
              <input
                type="checkbox"
                aria-label={weekday.name}
                checked={weekdays.includes(weekday.value)}
                onChange={(event) => toggleWeekday(weekday.value, event.target.checked)}
                className="peer size-10 cursor-pointer appearance-none rounded-full border border-line bg-surface transition-colors checked:border-accent checked:bg-accent hover:border-accent"
              />
              <span
                aria-hidden
                className="pointer-events-none absolute inset-0 flex items-center justify-center font-medium text-ink-soft peer-checked:text-on-accent"
              >
                {weekday.short}
              </span>
            </span>
          ))}
        </div>
      </fieldset>
      <TextField
        label="Duración prevista"
        hint="minutos, opcional"
        type="number"
        inputMode="numeric"
        min={1}
        max={600}
        value={minutes}
        onChange={(event) => setMinutes(event.target.value)}
      />
      <CheckField
        label="En pausa"
        hint="Sigue en el plan, pero no se pide registrarla."
        checked={paused}
        onChange={(event) => setPaused(event.target.checked)}
      />
      {paused && (
        <TextField
          label="Motivo de la pausa"
          hint="opcional"
          maxLength={1000}
          placeholder="Hasta la revisión del fisio"
          value={pauseNote}
          onChange={(event) => setPauseNote(event.target.value)}
        />
      )}
      <TextAreaField
        label="Notas"
        hint="opcional"
        maxLength={4000}
        value={notes}
        onChange={(event) => setNotes(event.target.value)}
      />
      <ExerciseEditor exercises={exercises} onChange={setExercises} />
      <FormActions>
        {routine && (
          <DeleteButton
            disabled={busy}
            onDelete={() =>
              remove.mutate({ params: { path: { routine_id: routine.id } } }, { onSuccess: onDone })
            }
          />
        )}
        <Button type="submit" disabled={busy}>
          {routine ? 'Guardar' : 'Crear rutina'}
        </Button>
      </FormActions>
    </form>
  )
}
