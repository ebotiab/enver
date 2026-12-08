// The exercise on the guided workout's screen, to be read at a glance with the phone in one hand:
// its picture, its name, the plan as a few big numbers and its sets. Everything else (how it is
// done, the person's note, the last time, the best mark) is one tap away, on its card.
import { Info, Repeat, Timer, Weight } from 'lucide-react'
import { useState, type ReactNode } from 'react'

import type { CatalogExercise, Exercise, ExerciseProgress } from '../../api/client'
import { formatCountdown } from '../../lib/countdown'
import { motionPictures } from './catalog'
import { ExerciseMotion } from './ExerciseMotion'
import { hasCard } from './card'
import { ExerciseSheet } from './ExerciseSheet'
import { DEFAULT_REST_SECONDS } from './guided'
import { GuidedSets } from './GuidedSets'
import { bestLoad, type SetDraft } from './progress'
import { exerciseDetail } from './routine'

type Props = {
  exercise: Exercise
  /** The exercise of the catalog it is linked to, when the catalog has it. */
  linked: CatalogExercise | undefined
  progress: ExerciseProgress | undefined
  sets: SetDraft[]
  waiting: boolean
  done: number
  onTick: (number: number) => void
  onEdit: (number: number, change: Partial<SetDraft>) => void
  onAdd: () => void
}

export function GuidedExercise({
  exercise,
  linked,
  progress,
  sets,
  waiting,
  done,
  onTick,
  onEdit,
  onAdd,
}: Props) {
  const [card, setCard] = useState(false)
  // Sets and reps, without the load and the rest: those have their own numbers.
  const plan = exerciseDetail({ ...exercise, load: '', rest_seconds: null })
  // The planned load only when the rows show no kilos: they already say it, set by set.
  const showsKilos = waiting || sets.some((set) => set.load !== '')
  const rest = exercise.rest_seconds ?? DEFAULT_REST_SECONDS
  const note = exercise.notes.trim() !== ''
  const hasFigures = Boolean(plan || (!showsKilos && exercise.load) || rest > 0)
  const cardButton = hasCard(exercise, linked, progress) && (
    <button
      type="button"
      title="Cómo se hace"
      // The dot says there is a note of the person's own.
      aria-label={note ? 'Cómo se hace, con tu nota' : 'Cómo se hace'}
      onClick={() => setCard(true)}
      className="relative inline-flex size-10 items-center justify-center rounded-xl bg-accent-soft text-accent hover:bg-accent/20"
    >
      <Info className="size-6" aria-hidden />
      {note && (
        <span
          aria-hidden
          className="absolute -top-0.5 -right-0.5 size-3 rounded-full border-2 border-paper bg-accent"
        />
      )}
    </button>
  )

  return (
    <section className="grid grid-cols-[minmax(0,1fr)] content-start gap-3">
      <ExerciseMotion
        // A new exercise starts its pictures again.
        key={exercise.name}
        pictures={linked ? motionPictures(linked) : []}
        compact={!exercise.catalog_id}
      />

      {/* The card's button never covers the picture: at the end of the figures' row, which has
          room to spare, or beside the name when there are no figures. */}
      <div className="flex items-start gap-2">
        <h2 className="line-clamp-2 min-w-0 flex-1 font-display text-2xl leading-tight font-semibold tracking-tight [overflow-wrap:anywhere]">
          {exercise.name}
        </h2>
        {!hasFigures && cardButton && <div className="-my-1.5 shrink-0">{cardButton}</div>}
      </div>

      {hasFigures && (
        <div className="flex flex-wrap items-center gap-2">
          {plan && <Figure icon={<Repeat className="size-5" />} label="Series" value={plan} />}
          {!showsKilos && exercise.load && (
            <Figure icon={<Weight className="size-5" />} label="Carga" value={exercise.load} />
          )}
          {rest > 0 && (
            <Figure
              icon={<Timer className="size-5" />}
              label="Descanso"
              value={formatCountdown(rest)}
            />
          )}
          {cardButton && <div className="ml-auto shrink-0">{cardButton}</div>}
        </div>
      )}

      <GuidedSets
        // A new exercise starts with its own boxes open or closed.
        key={`sets-${exercise.name}`}
        sets={sets}
        planned={exercise.reps}
        done={done}
        best={bestLoad(progress?.history ?? [])}
        waiting={waiting}
        onTick={onTick}
        onEdit={onEdit}
        onAdd={onAdd}
      />

      <ExerciseSheet
        open={card}
        onClose={() => setCard(false)}
        exercise={exercise}
        linked={linked}
        progress={progress}
      />
    </section>
  )
}

/** One number of the plan, big, with an icon for what it is. */
function Figure({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <p
      title={label}
      className="inline-flex max-w-full min-w-0 items-center gap-2 rounded-xl bg-accent-soft px-3 py-1.5"
    >
      <span aria-hidden className="text-accent">
        {icon}
      </span>
      <span className="sr-only">{label}: </span>
      <span className="truncate text-xl font-semibold tabular-nums">{value}</span>
    </p>
  )
}
