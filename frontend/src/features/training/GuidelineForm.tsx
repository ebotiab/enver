import { useState, type FormEvent } from 'react'

import { $api, type Guideline } from '../../api/client'
import { today } from '../../lib/dates'
import { Button } from '../../ui/Button'
import { DeleteButton } from '../../ui/DeleteButton'
import { CheckField, FormActions, TextAreaField, TextField } from '../../ui/Field'

type Props = {
  /** The guideline to edit; omit to write one. */
  guideline?: Guideline
  onDone: () => void
}

/** A guideline: what it says, when it applies and, optionally, the routines it is about. */
export function GuidelineForm({ guideline, onDone }: Props) {
  const routines = $api.useQuery('get', '/api/routines')
  const [title, setTitle] = useState(guideline?.title ?? '')
  const [body, setBody] = useState(guideline?.body ?? '')
  const [startsOn, setStartsOn] = useState(guideline?.starts_on ?? today())
  const [untilNotice, setUntilNotice] = useState(guideline ? guideline.ends_on === null : true)
  const [endsOn, setEndsOn] = useState(guideline?.ends_on ?? '')
  const [routineIds, setRoutineIds] = useState<number[]>(guideline?.routine_ids ?? [])
  const create = $api.useMutation('post', '/api/guidelines')
  const update = $api.useMutation('put', '/api/guidelines/{guideline_id}')
  const remove = $api.useMutation('delete', '/api/guidelines/{guideline_id}')
  const busy = create.isPending || update.isPending || remove.isPending

  function toggle(id: number, on: boolean) {
    setRoutineIds((current) =>
      on ? [...current, id].sort((a, b) => a - b) : current.filter((other) => other !== id),
    )
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    const sent = {
      title,
      body,
      starts_on: startsOn,
      ends_on: untilNotice ? null : endsOn,
      routine_ids: routineIds,
    }
    if (guideline) {
      update.mutate(
        { params: { path: { guideline_id: guideline.id } }, body: sent },
        { onSuccess: onDone },
      )
    } else create.mutate({ body: sent }, { onSuccess: onDone })
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <TextField
        label="Título"
        required
        maxLength={120}
        placeholder="Sin saltos, caminar en llano…"
        // oxlint-disable-next-line jsx-a11y/no-autofocus -- the sheet opens to type this
        autoFocus={!guideline}
        value={title}
        onChange={(event) => setTitle(event.target.value)}
      />
      <TextAreaField
        label="Texto"
        hint="opcional"
        maxLength={4000}
        value={body}
        onChange={(event) => setBody(event.target.value)}
      />
      <div className="grid grid-cols-2 gap-3">
        <TextField
          label="Desde"
          type="date"
          required
          value={startsOn}
          onChange={(event) => setStartsOn(event.target.value)}
        />
        {!untilNotice && (
          <TextField
            label="Hasta"
            type="date"
            required
            min={startsOn}
            value={endsOn}
            onChange={(event) => setEndsOn(event.target.value)}
          />
        )}
      </div>
      <CheckField
        label="Hasta nuevo aviso"
        hint="Sin fecha de fin."
        checked={untilNotice}
        onChange={(event) => setUntilNotice(event.target.checked)}
      />
      {routines.data && routines.data.length > 0 && (
        <fieldset className="grid gap-1">
          <legend className="mb-1 text-sm font-medium text-ink-soft">
            Rutinas a las que afecta
            <span className="font-normal text-ink-faint"> (ninguna: todo el entrenamiento)</span>
          </legend>
          {routines.data.map((routine) => (
            <CheckField
              key={routine.id}
              label={routine.name}
              checked={routineIds.includes(routine.id)}
              onChange={(event) => toggle(routine.id, event.target.checked)}
            />
          ))}
        </fieldset>
      )}
      <FormActions>
        {guideline && (
          <DeleteButton
            disabled={busy}
            onDelete={() =>
              remove.mutate(
                { params: { path: { guideline_id: guideline.id } } },
                { onSuccess: onDone },
              )
            }
          />
        )}
        <Button type="submit" disabled={busy}>
          {guideline ? 'Guardar' : 'Crear indicación'}
        </Button>
      </FormActions>
    </form>
  )
}
