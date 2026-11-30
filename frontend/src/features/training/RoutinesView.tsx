// Rutinas: what each routine is, the days it is planned on and its exercises.
import { ChevronDown, Pencil, Plus } from 'lucide-react'
import { useState } from 'react'

import { $api, type Routine } from '../../api/client'
import { Button, IconButton } from '../../ui/Button'
import { Empty, LoadError, Loading, Panel } from '../../ui/Page'
import { Sheet } from '../../ui/Sheet'
import { exerciseDetail, nextPosition, weekdaysLabel } from './routine'
import { StartButton } from './GuidedWorkout'
import { RoutineForm } from './RoutineForm'

type Props = {
  /** Start a guided workout of a routine. */
  onStart: (routine: Routine) => void
}

export function RoutinesView({ onStart }: Props) {
  const routines = $api.useQuery('get', '/api/routines')
  const [editing, setEditing] = useState<Routine | 'new' | null>(null)

  if (routines.isPending) return <Loading />
  if (routines.isError) return <LoadError retry={() => void routines.refetch()} />

  return (
    <>
      {routines.data.length === 0 ? (
        <Empty action={<Button onClick={() => setEditing('new')}>Nueva rutina</Button>}>
          Todavía no tienes rutinas.
        </Empty>
      ) : (
        <>
          <Panel className="divide-y divide-line">
            {routines.data.map((routine) => (
              <RoutineRow
                key={routine.id}
                routine={routine}
                onEdit={() => setEditing(routine)}
                onStart={onStart}
              />
            ))}
          </Panel>
          <Button className="mt-4" onClick={() => setEditing('new')}>
            <Plus className="size-5" aria-hidden />
            Nueva rutina
          </Button>
        </>
      )}
      <Sheet
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? 'Nueva rutina' : 'Editar rutina'}
      >
        {editing && (
          <RoutineForm
            routine={editing === 'new' ? undefined : editing}
            position={nextPosition(routines.data)}
            onDone={() => setEditing(null)}
          />
        )}
      </Sheet>
    </>
  )
}

function RoutineRow({
  routine,
  onEdit,
  onStart,
}: {
  routine: Routine
  onEdit: () => void
  onStart: (routine: Routine) => void
}) {
  const exercises = routine.exercises ?? []
  const facts = [weekdaysLabel(routine.weekdays)]
  if (routine.target_minutes) facts.push(`${routine.target_minutes} min`)

  return (
    // The edit button sits beside the summary, not inside it: a button inside a summary would
    // also open and close the row.
    <div className="relative">
      <details className="group">
        <summary className="flex min-h-14 list-none items-center gap-2 py-3 pr-14 pl-4 [&::-webkit-details-marker]:hidden">
          <ChevronDown
            className="size-5 shrink-0 text-ink-faint transition-transform group-open:rotate-180"
            aria-hidden
          />
          <span className="min-w-0 flex-1">
            <span className="block font-medium">{routine.name}</span>
            <span className="block text-sm text-ink-soft">{facts.join(', ')}</span>
          </span>
          {routine.paused && (
            <span className="shrink-0 rounded-full bg-accent-soft px-2.5 py-0.5 text-sm font-medium">
              En pausa
            </span>
          )}
        </summary>
        <div className="px-4 pb-4 pl-11">
          {routine.paused && routine.pause_note && (
            <p className="mb-2 text-ink-soft">{routine.pause_note}</p>
          )}
          {routine.notes && <p className="mb-2 whitespace-pre-line">{routine.notes}</p>}
          {exercises.length === 0 ? (
            <p className="text-ink-soft">Sin ejercicios todavía.</p>
          ) : (
            <ol className="grid gap-2" aria-label={`Ejercicios de ${routine.name}`}>
              {exercises.map((exercise, index) => {
                const detail = exerciseDetail(exercise)
                return (
                  // Exercises have no id and may repeat: their place in the list identifies them.
                  <li key={index}>
                    <span className="block font-medium">{exercise.name}</span>
                    {detail && <span className="block text-sm text-ink-soft">{detail}</span>}
                    {exercise.notes && (
                      <span className="block text-sm text-ink-soft">{exercise.notes}</span>
                    )}
                  </li>
                )
              })}
            </ol>
          )}
          <StartButton routine={routine} onStart={onStart} className="mt-4" />
        </div>
      </details>
      <IconButton
        label={`Editar ${routine.name}`}
        onClick={onEdit}
        className="absolute top-2 right-2"
      >
        <Pencil className="size-5" aria-hidden />
      </IconButton>
    </div>
  )
}
