import { useState, type FormEvent } from 'react'

import { $api, type FlatItem } from '../../api/client'
import { Button } from '../../ui/Button'
import { DeleteButton } from '../../ui/DeleteButton'
import { FormActions, SelectField, TextAreaField, TextField } from '../../ui/Field'
import { FLAT_SCOPES, FLAT_STATUSES } from './flat'

type Props = {
  /** The item to edit; omit to add one. */
  item?: FlatItem
  onDone: () => void
}

export function FlatItemForm({ item, onDone }: Props) {
  const [title, setTitle] = useState(item?.title ?? '')
  const [notes, setNotes] = useState(item?.notes ?? '')
  const [status, setStatus] = useState<FlatItem['status']>(item?.status ?? 'todo')
  const [scope, setScope] = useState<FlatItem['scope']>(item?.scope ?? 'common')
  const create = $api.useMutation('post', '/api/flat-items')
  const update = $api.useMutation('put', '/api/flat-items/{item_id}')
  const remove = $api.useMutation('delete', '/api/flat-items/{item_id}')
  const busy = create.isPending || update.isPending || remove.isPending

  function submit(event: FormEvent) {
    event.preventDefault()
    const body = { title, notes, status, scope }
    if (item) {
      update.mutate({ params: { path: { item_id: item.id } }, body }, { onSuccess: onDone })
    } else create.mutate({ body }, { onSuccess: onDone })
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <TextField
        label="Qué"
        required
        maxLength={200}
        // oxlint-disable-next-line jsx-a11y/no-autofocus -- the sheet opens to type this
        autoFocus={!item}
        value={title}
        onChange={(event) => setTitle(event.target.value)}
      />
      <div className="grid grid-cols-2 gap-3">
        <SelectField
          label="Estado"
          value={status}
          onChange={(event) => setStatus(event.target.value as FlatItem['status'])}
        >
          {FLAT_STATUSES.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="De quién"
          value={scope}
          onChange={(event) => setScope(event.target.value as FlatItem['scope'])}
        >
          {FLAT_SCOPES.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </SelectField>
      </div>
      <TextAreaField
        label="Notas"
        maxLength={2000}
        value={notes}
        onChange={(event) => setNotes(event.target.value)}
      />
      <FormActions>
        {item && (
          <DeleteButton
            disabled={busy}
            onDelete={() =>
              remove.mutate({ params: { path: { item_id: item.id } } }, { onSuccess: onDone })
            }
          />
        )}
        <Button type="submit" disabled={busy}>
          {item ? 'Guardar' : 'Añadir'}
        </Button>
      </FormActions>
    </form>
  )
}
