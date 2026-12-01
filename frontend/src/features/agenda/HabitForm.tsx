// A habit: its name and the weekdays it is due. An existing one can be archived (it leaves Hoy and
// keeps its history) or deleted with its history.
import { useState, type FormEvent } from 'react'

import { $api, type Habit } from '../../api/client'
import { Button } from '../../ui/Button'
import { DeleteButton } from '../../ui/DeleteButton'
import { FormActions, TextField } from '../../ui/Field'
import { WeekdayPicker } from '../../ui/WeekdayPicker'

const EVERY_DAY = [1, 2, 3, 4, 5, 6, 7]

export function HabitForm({
  habit,
  position,
  onDone,
}: {
  habit?: Habit
  /** Where a new habit goes: after the existing ones. */
  position: number
  onDone: () => void
}) {
  const [name, setName] = useState(habit?.name ?? '')
  const [weekdays, setWeekdays] = useState<number[]>(habit?.weekdays ?? EVERY_DAY)
  const create = $api.useMutation('post', '/api/habits')
  const update = $api.useMutation('put', '/api/habits/{habit_id}')
  const remove = $api.useMutation('delete', '/api/habits/{habit_id}')
  const busy = create.isPending || update.isPending || remove.isPending

  function submit(event: FormEvent) {
    event.preventDefault()
    if (weekdays.length === 0) return
    if (habit) {
      update.mutate(
        {
          params: { path: { habit_id: habit.id } },
          body: { name, position: habit.position, weekdays },
        },
        { onSuccess: onDone },
      )
    } else create.mutate({ body: { name, position, weekdays } }, { onSuccess: onDone })
  }

  function archive(existing: Habit) {
    update.mutate(
      {
        params: { path: { habit_id: existing.id } },
        body: { name: existing.name, position: existing.position, archived: true },
      },
      { onSuccess: onDone },
    )
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <TextField
        label="Hábito"
        required
        maxLength={120}
        placeholder="Leer 20 minutos"
        // oxlint-disable-next-line jsx-a11y/no-autofocus -- the sheet opens to type this
        autoFocus={!habit}
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <div>
        <WeekdayPicker label="Días en que toca" value={weekdays} onChange={setWeekdays} />
        <p
          className={
            weekdays.length === 0 ? 'mt-1.5 text-sm text-danger' : 'mt-1.5 text-sm text-ink-soft'
          }
        >
          {weekdays.length === 0
            ? 'Elige al menos un día.'
            : 'Los días que no toca no rompen la racha ni aparecen en Hoy.'}
        </p>
      </div>
      <FormActions>
        {habit && (
          <>
            <DeleteButton
              disabled={busy}
              onDelete={() =>
                remove.mutate({ params: { path: { habit_id: habit.id } } }, { onSuccess: onDone })
              }
            />
            <Button variant="outline" disabled={busy} onClick={() => archive(habit)}>
              Archivar
            </Button>
          </>
        )}
        <Button type="submit" disabled={busy || weekdays.length === 0}>
          {habit ? 'Guardar' : 'Añadir hábito'}
        </Button>
      </FormActions>
    </form>
  )
}
