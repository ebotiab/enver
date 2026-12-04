import { Clock } from 'lucide-react'
import { useState, type FormEvent } from 'react'

import { $api, type Routine, type Workout } from '../../api/client'
import { useProfile } from '../../app/session'
import { formatSpan, today } from '../../lib/dates'
import { Button } from '../../ui/Button'
import { DeleteButton } from '../../ui/DeleteButton'
import { FormActions, SelectField, TextAreaField, TextField } from '../../ui/Field'
import { GuidelineNotes } from './GuidelineNotes'
import { forRoutine } from './guidelines'
import { STATUS_LABELS } from './labels'
import {
  exercisesOf,
  lastSessionLabel,
  startingExercises,
  toSets,
  type ExerciseSets,
} from './progress'
import { exerciseDetail } from './routine'
import { SetsEditor } from './SetsEditor'

type Status = Workout['status']

type Props = {
  /** The workout to edit; omit to log one. */
  workout?: Workout
  /** For a new workout: the routine it follows, which names it and suggests its minutes. */
  routine?: Pick<Routine, 'id' | 'name' | 'target_minutes'>
  day?: string
  onDone: () => void
}

function optionalInt(text: string): number | null {
  return text === '' ? null : Number(text)
}

/**
 * What was done on a day. Each routine is logged on its own: logging the gym session says
 * nothing about the knee routine, and the other way round.
 */
export function WorkoutForm({ workout, routine, day, onDone }: Props) {
  const timeZone = useProfile().data?.timezone
  const routines = $api.useQuery('get', '/api/routines')
  const guidelines = $api.useQuery('get', '/api/guidelines')
  const [routineId, setRoutineId] = useState(String(workout?.routine_id ?? routine?.id ?? ''))
  const [title, setTitle] = useState(workout?.title ?? routine?.name ?? '')
  const [date, setDate] = useState(workout?.day ?? day ?? today())
  const [status, setStatus] = useState<Status>(workout?.status ?? 'done')
  const [minutes, setMinutes] = useState(String(workout?.minutes ?? routine?.target_minutes ?? ''))
  const [effort, setEffort] = useState(String(workout?.effort ?? ''))
  const [pain, setPain] = useState(String(workout?.pain ?? ''))
  const [notes, setNotes] = useState(workout?.notes ?? '')
  // Null: the sets are not written down. Optional: a workout is logged without them too.
  const [sets, setSets] = useState<ExerciseSets[] | null>(() =>
    workout?.sets?.length ? exercisesOf(workout.sets) : null,
  )
  const create = $api.useMutation('post', '/api/workouts')
  const update = $api.useMutation('put', '/api/workouts/{workout_id}')
  const remove = $api.useMutation('delete', '/api/workouts/{workout_id}')
  const busy = create.isPending || update.isPending || remove.isPending
  // Only those about this routine: a restriction on another one does not apply here.
  const toKeepInMind = forRoutine(guidelines.data ?? [], routineId ? Number(routineId) : null, date)
  const chosen = routines.data?.find((candidate) => String(candidate.id) === routineId)
  const exercises = chosen?.exercises ?? []
  const progress = $api.useQuery(
    'get',
    '/api/routines/{routine_id}/progress',
    { params: { path: { routine_id: Number(routineId) } } },
    { enabled: exercises.length > 0 },
  )
  const hints: Record<string, string> = {}
  exercises.forEach((exercise, index) => {
    const last = progress.data?.[index]?.last
    const planned = exerciseDetail(exercise)
    if (last) hints[exercise.name] = lastSessionLabel(last)
    else if (planned) hints[exercise.name] = `Planificado: ${planned}`
  })

  function chooseRoutine(id: string) {
    setRoutineId(id)
    // The sets written down were for the other routine's exercises.
    setSets(null)
    const chosen = routines.data?.find((candidate) => String(candidate.id) === id)
    if (chosen) {
      setTitle(chosen.name)
      if (chosen.target_minutes && minutes === '') setMinutes(String(chosen.target_minutes))
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    const body = {
      routine_id: routineId ? Number(routineId) : null,
      day: date,
      title,
      status,
      minutes: optionalInt(minutes),
      effort: optionalInt(effort),
      pain: optionalInt(pain),
      notes,
      sets: sets ? toSets(sets) : [],
      // The whole workout is replaced: the times it came with go back, or they would be lost.
      started_at: workout?.started_at ?? null,
      ended_at: workout?.ended_at ?? null,
    }
    if (workout) {
      update.mutate({ params: { path: { workout_id: workout.id } }, body }, { onSuccess: onDone })
    } else create.mutate({ body }, { onSuccess: onDone })
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <SelectField
        label="Rutina"
        value={routineId}
        onChange={(event) => chooseRoutine(event.target.value)}
      >
        <option value="">Otra actividad</option>
        {routines.data?.map((candidate) => (
          <option key={candidate.id} value={candidate.id}>
            {candidate.name}
          </option>
        ))}
      </SelectField>
      {workout?.started_at && workout.ended_at && (
        <p className="flex items-center gap-2 text-ink-soft">
          <Clock className="size-4" aria-hidden />
          <span>
            <span className="sr-only">Horario: </span>
            {formatSpan(workout.started_at, workout.ended_at, timeZone)}
          </span>
        </p>
      )}
      <GuidelineNotes guidelines={toKeepInMind} label="Indicaciones para este entreno" />
      <TextField
        label="Qué has hecho"
        required
        maxLength={120}
        placeholder="Paseo, bici, partido…"
        value={title}
        onChange={(event) => setTitle(event.target.value)}
      />
      <div className="grid grid-cols-2 gap-3">
        <TextField
          label="Día"
          type="date"
          required
          // A date field is as wide as the browser's widest date unless told otherwise.
          className="min-w-0"
          value={date}
          onChange={(event) => setDate(event.target.value)}
        />
        <SelectField
          label="Resultado"
          value={status}
          onChange={(event) => setStatus(event.target.value as Status)}
        >
          {Object.entries(STATUS_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </SelectField>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <TextField
          label="Minutos"
          type="number"
          inputMode="numeric"
          min={0}
          max={1440}
          value={minutes}
          onChange={(event) => setMinutes(event.target.value)}
        />
        <TextField
          label="Esfuerzo"
          hint="1-10"
          type="number"
          inputMode="numeric"
          min={1}
          max={10}
          value={effort}
          onChange={(event) => setEffort(event.target.value)}
        />
        <TextField
          label="Dolor"
          hint="0-10"
          type="number"
          inputMode="numeric"
          min={0}
          max={10}
          value={pain}
          onChange={(event) => setPain(event.target.value)}
        />
      </div>
      {sets ? (
        <section className="grid gap-3" aria-label="Series">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-semibold">Series</h3>
            <Button variant="quiet" size="sm" onClick={() => setSets(null)}>
              No anotar series
            </Button>
          </div>
          <SetsEditor exercises={sets} onChange={setSets} hints={hints} />
        </section>
      ) : (
        exercises.length > 0 && (
          <Button
            variant="outline"
            // Without the last session, the plan could offer more than what was done.
            disabled={progress.isLoading || progress.isLoadingError}
            onClick={() => setSets(startingExercises(exercises, progress.data ?? []))}
          >
            Anotar series
          </Button>
        )
      )}
      <TextAreaField
        label="Notas"
        hint="opcional"
        value={notes}
        onChange={(event) => setNotes(event.target.value)}
      />
      <FormActions>
        {workout && (
          <DeleteButton
            disabled={busy}
            onDelete={() =>
              remove.mutate({ params: { path: { workout_id: workout.id } } }, { onSuccess: onDone })
            }
          />
        )}
        <Button type="submit" disabled={busy}>
          {workout ? 'Guardar' : 'Registrar'}
        </Button>
      </FormActions>
    </form>
  )
}
