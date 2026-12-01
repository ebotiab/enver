import { useState, type FormEvent } from 'react'

import { $api, type Task } from '../../api/client'
import { Button } from '../../ui/Button'
import { DeleteButton } from '../../ui/DeleteButton'
import { FormActions, SelectField, TextAreaField, TextField } from '../../ui/Field'
import { REPEAT_OPTIONS, repeatNote, type Repeat } from './repeat'

type Props = {
  /** The task to edit; omit to create one. */
  task?: Task
  /** Due date of a new task. */
  dueOn?: string
  onDone: () => void
}

export function TaskForm({ task, dueOn, onDone }: Props) {
  const [title, setTitle] = useState(task?.title ?? '')
  const [due, setDue] = useState(task?.due_on ?? dueOn ?? '')
  const [notes, setNotes] = useState(task?.notes ?? '')
  const [repeat, setRepeat] = useState<Repeat | ''>(task?.repeat ?? '')
  const create = $api.useMutation('post', '/api/tasks')
  const update = $api.useMutation('put', '/api/tasks/{task_id}')
  const remove = $api.useMutation('delete', '/api/tasks/{task_id}')
  const busy = create.isPending || update.isPending || remove.isPending

  function submit(event: FormEvent) {
    event.preventDefault()
    const body = {
      title,
      notes,
      due_on: due || null,
      done: task?.done ?? false,
      repeat: repeat || null,
    }
    if (task) update.mutate({ params: { path: { task_id: task.id } }, body }, { onSuccess: onDone })
    else create.mutate({ body }, { onSuccess: onDone })
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <TextField
        label="Tarea"
        required
        maxLength={200}
        // oxlint-disable-next-line jsx-a11y/no-autofocus -- the sheet opens to type this
        autoFocus={!task}
        value={title}
        onChange={(event) => setTitle(event.target.value)}
      />
      <div className="grid grid-cols-2 gap-3">
        <TextField
          label="Para el"
          hint={repeat ? undefined : 'opcional'}
          type="date"
          // A task that repeats counts from its date.
          required={repeat !== ''}
          value={due}
          onChange={(event) => setDue(event.target.value)}
        />
        <SelectField
          label="Se repite"
          value={repeat}
          onChange={(event) => setRepeat(event.target.value as Repeat | '')}
        >
          <option value="">No</option>
          {REPEAT_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </SelectField>
      </div>
      {repeat ? (
        <p className="-mt-2 text-sm text-ink-soft">
          Al completarla aparece la siguiente. {repeatNote(repeat, due)}
        </p>
      ) : (
        task?.repeat && (
          <p className="-mt-2 text-sm text-ink-soft">
            Dejará de repetirse. Las ya completadas se quedan.
          </p>
        )
      )}
      <TextAreaField
        label="Notas"
        hint="opcional"
        value={notes}
        onChange={(event) => setNotes(event.target.value)}
      />
      <FormActions>
        {task && (
          <DeleteButton
            disabled={busy}
            onDelete={() =>
              remove.mutate({ params: { path: { task_id: task.id } } }, { onSuccess: onDone })
            }
          />
        )}
        <Button type="submit" disabled={busy}>
          {task ? 'Guardar' : 'Añadir tarea'}
        </Button>
      </FormActions>
    </form>
  )
}
