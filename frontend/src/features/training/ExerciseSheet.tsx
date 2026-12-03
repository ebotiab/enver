// An exercise's card: how it is done (the catalog's pictures and numbered steps, the muscles and
// the equipment), the person's own note, the last session, the best mark and the load over time.
// Each part shows only when there is something in it: an exercise without the catalog, a note
// or a history shows what it has, with no empty headings. Opened from the guided workout.
import { Trophy } from 'lucide-react'
import type { ReactNode } from 'react'

import type { CatalogExercise, Exercise, ExerciseProgress } from '../../api/client'
import { formatDayMonth } from '../../lib/dates'
import { LineChart } from '../../ui/LineChart'
import { Sheet } from '../../ui/Sheet'
import { label, motionPictures } from './catalog'
import { ExerciseStill } from './ExerciseMotion'
import { bestMark, formatKg, loadPoints, setLabel } from './progress'

type Props = {
  open: boolean
  onClose: () => void
  exercise: Exercise
  /** The exercise of the catalog it is linked to, when the catalog has it. */
  linked: CatalogExercise | undefined
  progress: ExerciseProgress | undefined
}

export function ExerciseSheet({ open, onClose, exercise, linked, progress }: Props) {
  const pictures = linked ? motionPictures(linked) : []
  const steps = linked?.steps ?? []
  const tags = linked
    ? [...linked.primary_muscles, ...(linked.equipment ? [linked.equipment] : [])]
    : []
  const note = exercise.notes.trim()
  const last = progress?.last ?? null
  const lastSets = last ? last.sets.map(setLabel).filter(Boolean) : []
  const best = bestMark(progress?.history ?? [])
  const points = loadPoints(progress?.history ?? [])

  return (
    <Sheet open={open} onClose={onClose} title={exercise.name}>
      {/* One column that gives way: the chart is as wide as its drawing and would push past. */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 [overflow-wrap:anywhere]">
        {pictures.length > 0 && (
          <div className={pictures.length > 1 ? 'grid grid-cols-2 gap-2' : 'grid'}>
            {pictures.map((src) => (
              <ExerciseStill key={src} src={src} />
            ))}
          </div>
        )}

        {tags.length > 0 && (
          <ul aria-label="Músculos y material" className="-mt-2 flex flex-wrap gap-2">
            {tags.map((tag, place) => (
              <li
                key={tag}
                className={
                  place < (linked?.primary_muscles.length ?? 0)
                    ? 'rounded-full bg-accent-soft px-3 py-1 text-sm font-medium'
                    : 'rounded-full border border-line px-3 py-1 text-sm text-ink-soft'
                }
              >
                {label(tag)}
              </li>
            ))}
          </ul>
        )}

        {steps.length > 0 && (
          <Part title="Cómo se hace">
            <ol className="grid gap-4">
              {steps.map((step, place) => (
                <li key={step} className="flex gap-3">
                  <span
                    aria-hidden
                    className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent-soft font-semibold text-accent tabular-nums"
                  >
                    {place + 1}
                  </span>
                  <p className="pt-1 text-base leading-relaxed">{step}</p>
                </li>
              ))}
            </ol>
          </Part>
        )}

        {note && (
          <Part title="Tu nota">
            <p className="rounded-xl border-l-[3px] border-accent bg-accent-soft px-3 py-2 text-base leading-relaxed whitespace-pre-line">
              {note}
            </p>
          </Part>
        )}

        {(last || best) && (
          <div className="grid grid-cols-[minmax(0,1fr)] gap-6 sm:grid-cols-2">
            {last && (
              <Part title={`Última vez · ${formatDayMonth(last.day)}`}>
                {lastSets.length > 0 ? (
                  <ul aria-label="Series de la última vez" className="flex flex-wrap gap-2">
                    {lastSets.map((set, place) => (
                      <li
                        // Two sets can read the same.
                        // oxlint-disable-next-line react/no-array-index-key
                        key={place}
                        className="rounded-lg border border-line px-2.5 py-1 font-medium tabular-nums"
                      >
                        {set}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-ink-soft">
                    {last.sets.length === 1 ? '1 serie' : `${last.sets.length} series`}
                  </p>
                )}
              </Part>
            )}
            {best && (
              <Part title="Mejor marca">
                <p className="flex items-center gap-2">
                  <span className="flex size-8 items-center justify-center rounded-full bg-accent text-on-accent">
                    <Trophy className="size-4" aria-hidden />
                  </span>
                  <span className="text-xl font-semibold tabular-nums">
                    {formatKg(best.load_kg)}
                  </span>
                  <span className="text-ink-soft">{formatDayMonth(best.day)}</span>
                </p>
              </Part>
            )}
          </div>
        )}

        {points.length > 1 && (
          <Part title="Carga">
            <LineChart points={points} label={`Carga de ${exercise.name}`} format={formatKg} />
          </Part>
        )}
      </div>
    </Sheet>
  )
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
      <h3 className="text-sm font-semibold tracking-wide text-ink-soft uppercase">{title}</h3>
      {children}
    </section>
  )
}
