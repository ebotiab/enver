// Rutinas: each routine as a card that shows at a glance what it is (its days, its minutes and the
// pictures of its exercises) and starts it in one tap. Opening a card lists its exercises with
// their numbers; their notes, steps and charts are in each exercise's card. Long notes are cut to
// two lines and shown, with the exercises, once the card is open.
import {
  CalendarDays,
  ChevronDown,
  Clock,
  Dumbbell,
  ListChecks,
  Pause,
  Pencil,
  Plus,
} from 'lucide-react'
import { useState } from 'react'

import { $api, type CatalogExercise, type Routine } from '../../api/client'
import { cx } from '../../lib/cx'
import { Button, IconButton } from '../../ui/Button'
import { Chip } from '../../ui/Chip'
import { Empty, LoadError, Loading, Panel } from '../../ui/Page'
import { Sheet } from '../../ui/Sheet'
import { ClampedText } from './ClampedText'
import { ExerciseThumb } from './ExerciseThumb'
import { StartButton } from './GuidedWorkout'
import { nextPosition, weekdaysLabel } from './routine'
import { RoutineExercises } from './RoutineExercises'
import { RoutineForm } from './RoutineForm'
import { useCatalog } from './useCatalog'
import { pictureStrip } from './week'

/** At most this many tiles in a card's strip: the pictures and, past them, the count of the rest. */
const TILES = 5

type Props = {
  /** Start a guided workout of a routine. */
  onStart: (routine: Routine) => void
}

export function RoutinesView({ onStart }: Props) {
  const routines = $api.useQuery('get', '/api/routines')
  const catalog = useCatalog()
  const [editing, setEditing] = useState<Routine | 'new' | null>(null)

  if (routines.isPending) return <Loading />
  if (routines.isLoadingError) return <LoadError retry={() => void routines.refetch()} />

  return (
    <>
      {routines.data.length === 0 ? (
        <Empty action={<Button onClick={() => setEditing('new')}>Nueva rutina</Button>}>
          Todavía no tienes rutinas.
        </Empty>
      ) : (
        <>
          <ul
            aria-label="Rutinas"
            className="grid grid-cols-[minmax(0,1fr)] items-start gap-3 md:grid-cols-[repeat(2,minmax(0,1fr))] md:gap-4"
          >
            {routines.data.map((routine) => (
              <li key={routine.id} className="min-w-0">
                <RoutineTile
                  routine={routine}
                  catalog={catalog.data}
                  onEdit={() => setEditing(routine)}
                  onStart={onStart}
                />
              </li>
            ))}
          </ul>
          <Button variant="outline" className="mt-4" onClick={() => setEditing('new')}>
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

function RoutineTile({
  routine,
  catalog,
  onEdit,
  onStart,
}: {
  routine: Routine
  catalog: readonly CatalogExercise[] | undefined
  onEdit: () => void
  onStart: (routine: Routine) => void
}) {
  const exercises = routine.exercises ?? []
  const pictured = exercises.some((exercise) => exercise.catalog_id)
  const { shown, more } = pictureStrip(exercises, TILES)
  // How each exercise has gone is only asked for once the routine is opened.
  const [open, setOpen] = useState(false)
  const progress = $api.useQuery(
    'get',
    '/api/routines/{routine_id}/progress',
    { params: { path: { routine_id: routine.id } } },
    { enabled: open && exercises.length > 0 },
  )
  const pauseNote = routine.paused ? routine.pause_note.trim() : ''
  const notes = routine.notes.trim()
  // The notes and the exercises are what opening shows; a card with neither has nothing to open.
  const openable = exercises.length > 0 || Boolean(pauseNote || notes)

  return (
    <article aria-label={routine.name}>
      <Panel className="relative grid grid-cols-[minmax(0,1fr)] gap-2.5 px-4 py-3">
        {/* The edit button sits beside the toggle, not inside it: one button cannot hold another. */}
        <button
          type="button"
          aria-expanded={open}
          disabled={!openable}
          onClick={() => setOpen((shown) => !shown)}
          className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2.5 text-left"
        >
          {/* The name has the whole width up to the pencil: what else the card says goes below. */}
          <span className="min-w-0 pr-11 font-display text-xl leading-tight font-semibold [overflow-wrap:anywhere]">
            {routine.name}
          </span>
          <span className="flex min-w-0 flex-wrap items-center gap-2">
            {exercises.length > 0 && !pictured && (
              // Nothing linked to the catalog: one neutral sign instead of a strip of empty tiles.
              <span
                aria-hidden
                className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-line text-ink-faint"
              >
                <Dumbbell className="size-4.5" />
              </span>
            )}
            {routine.paused && (
              // A state, not a button: no fill and no border, only the sign and the word.
              <span className="inline-flex shrink-0 items-center gap-1 pr-1 text-sm font-semibold">
                <Pause className="size-4 shrink-0" strokeWidth={2.75} aria-hidden />
                En pausa
              </span>
            )}
            <Chip icon={CalendarDays}>{weekdaysLabel(routine.weekdays)}</Chip>
            {routine.target_minutes ? <Chip icon={Clock}>{routine.target_minutes} min</Chip> : null}
            {/* On hold, the state takes the count's place: the pictures and the list still show it. */}
            {exercises.length > 0 && !routine.paused && (
              <Chip icon={ListChecks}>
                {exercises.length === 1 ? '1 ejercicio' : `${exercises.length} ejercicios`}
              </Chip>
            )}
          </span>
          {pictured && !open && (
            // The names are read in the list once the card is open: here the pictures only show.
            <span aria-hidden className="grid grid-cols-[repeat(5,minmax(0,1fr))] gap-1.5">
              {shown.map((exercise, place) => (
                // Two exercises can share a name: their place tells them apart.
                // oxlint-disable-next-line react/no-array-index-key
                <ExerciseThumb key={place} exercise={exercise} catalog={catalog} size="tile" />
              ))}
              {more > 0 && (
                <span className="flex aspect-[4/3] min-w-0 items-center justify-center rounded-xl bg-accent-soft font-display text-lg font-semibold text-accent">
                  +{more}
                </span>
              )}
            </span>
          )}
        </button>
        <IconButton
          label={`Editar ${routine.name}`}
          onClick={onEdit}
          className="absolute top-2 right-2"
        >
          <Pencil className="size-5" aria-hidden />
        </IconButton>

        {open && pauseNote && (
          <ClampedText
            text={pauseNote}
            className="rounded-xl bg-paper px-3 py-2 text-sm text-ink-soft"
          />
        )}
        {open && notes && <ClampedText text={notes} className="text-sm text-ink-soft" />}

        {open && exercises.length > 0 && (
          <RoutineExercises routine={routine} catalog={catalog} progress={progress.data} />
        )}

        <div className="flex min-w-0 items-center gap-2">
          {exercises.length > 0 ? (
            <StartButton routine={routine} onStart={onStart} className="min-h-11 flex-1 text-lg" />
          ) : (
            <>
              <span className="min-w-0 flex-1 text-ink-soft">Sin ejercicios todavía</span>
              <Button variant="outline" onClick={onEdit}>
                Añadir
              </Button>
            </>
          )}
          {openable && (
            <button
              type="button"
              aria-label={open ? `Plegar ${routine.name}` : `Ver ${routine.name}`}
              title={open ? 'Plegar' : 'Ver ejercicios y notas'}
              aria-expanded={open}
              onClick={() => setOpen((shown) => !shown)}
              className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-line text-ink-soft transition-colors hover:bg-accent-soft hover:text-ink"
            >
              <ChevronDown
                aria-hidden
                className={cx('size-5 transition-transform', open && 'rotate-180')}
              />
            </button>
          )}
        </div>
      </Panel>
    </article>
  )
}
