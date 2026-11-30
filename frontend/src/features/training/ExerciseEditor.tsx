// The exercises of a routine while it is being edited: add, remove, reorder and fill in.
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'

import { Button, IconButton } from '../../ui/Button'
import { TextField } from '../../ui/Field'
import { emptyDraft, moved, type ExerciseDraft } from './routine'

type Props = {
  exercises: ExerciseDraft[]
  onChange: (exercises: ExerciseDraft[]) => void
}

export function ExerciseEditor({ exercises, onChange }: Props) {
  function set(key: number, changes: Partial<ExerciseDraft>) {
    onChange(
      exercises.map((exercise) => (exercise.key === key ? { ...exercise, ...changes } : exercise)),
    )
  }

  function add() {
    // Keys only need to differ within this list: one more than the highest in use.
    const key = exercises.reduce((next, exercise) => Math.max(next, exercise.key + 1), 0)
    onChange([...exercises, emptyDraft(key)])
  }

  return (
    <div className="grid gap-3">
      <h3 className="text-base font-semibold">Ejercicios</h3>
      {exercises.length === 0 && <p className="text-ink-soft">Sin ejercicios todavía.</p>}
      {exercises.map((exercise, index) => {
        const title = `Ejercicio ${index + 1}`
        return (
          <fieldset key={exercise.key} className="rounded-xl border border-line px-3 pb-3">
            {/* The legend names the group, so "Nombre" reads as the name of this exercise. */}
            <legend className="px-1.5 font-medium">{title}</legend>
            <div className="grid gap-3 pt-1">
              <TextField
                label="Nombre"
                required
                maxLength={120}
                value={exercise.name}
                onChange={(event) => set(exercise.key, { name: event.target.value })}
              />
              <div className="grid grid-cols-2 gap-3">
                <TextField
                  label="Series"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={50}
                  value={exercise.sets}
                  onChange={(event) => set(exercise.key, { sets: event.target.value })}
                />
                <TextField
                  label="Repeticiones"
                  maxLength={60}
                  placeholder="8-10, 30 s…"
                  value={exercise.reps}
                  onChange={(event) => set(exercise.key, { reps: event.target.value })}
                />
                <TextField
                  label="Carga"
                  maxLength={60}
                  placeholder="40 kg"
                  value={exercise.load}
                  onChange={(event) => set(exercise.key, { load: event.target.value })}
                />
                <TextField
                  label="Descanso"
                  hint="segundos"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={3600}
                  value={exercise.rest}
                  onChange={(event) => set(exercise.key, { rest: event.target.value })}
                />
              </div>
              <TextField
                label="Notas"
                hint="opcional"
                maxLength={1000}
                value={exercise.notes}
                onChange={(event) => set(exercise.key, { notes: event.target.value })}
              />
              <div className="-my-1 flex justify-end">
                <IconButton
                  label={`Subir el ejercicio ${index + 1}`}
                  disabled={index === 0}
                  onClick={() => onChange(moved(exercises, index, -1))}
                >
                  <ArrowUp className="size-5" aria-hidden />
                </IconButton>
                <IconButton
                  label={`Bajar el ejercicio ${index + 1}`}
                  disabled={index === exercises.length - 1}
                  onClick={() => onChange(moved(exercises, index, 1))}
                >
                  <ArrowDown className="size-5" aria-hidden />
                </IconButton>
                <IconButton
                  label={`Quitar el ejercicio ${index + 1}`}
                  onClick={() => onChange(exercises.filter((other) => other.key !== exercise.key))}
                >
                  <Trash2 className="size-5" aria-hidden />
                </IconButton>
              </div>
            </div>
          </fieldset>
        )
      })}
      <Button variant="outline" className="justify-self-start" onClick={add}>
        <Plus className="size-5" aria-hidden />
        Añadir ejercicio
      </Button>
    </div>
  )
}
