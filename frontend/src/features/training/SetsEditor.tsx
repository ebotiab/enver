// The sets of a workout while they are written down: per exercise, the reps and load of each set.
import { Plus, X } from 'lucide-react'

import { Button, IconButton } from '../../ui/Button'
import type { ExerciseSets, SetDraft } from './progress'

type Props = {
  exercises: ExerciseSets[]
  onChange: (exercises: ExerciseSets[]) => void
  /** What to remember while filling in an exercise, by its name: the last session or the plan. */
  hints: Record<string, string>
}

const INPUT =
  'w-full min-w-0 rounded-xl border border-line bg-surface px-3 py-2 text-base text-ink focus:border-accent'

export function SetsEditor({ exercises, onChange, hints }: Props) {
  function change(index: number, sets: SetDraft[]) {
    onChange(exercises.map((group, at) => (at === index ? { ...group, sets } : group)))
  }

  return (
    <div className="grid gap-3">
      {exercises.map((group, index) => {
        const { exercise, sets } = group
        const hint = hints[exercise]
        return (
          // Exercises may repeat in a routine: their place in the list identifies them.
          <fieldset key={index} className="rounded-xl border border-line px-3 pb-3">
            <legend className="px-1.5 font-medium">{exercise}</legend>
            {hint && <p className="text-sm text-ink-soft">{hint}</p>}
            {sets.length > 0 && (
              <div
                className="mt-2 grid grid-cols-[3.5rem_1fr_1fr_2.5rem] items-center gap-x-2 gap-y-2"
                role="group"
                aria-label={`Series de ${exercise}`}
              >
                <span aria-hidden />
                <span aria-hidden className="text-sm font-medium text-ink-soft">
                  Reps
                </span>
                <span aria-hidden className="text-sm font-medium text-ink-soft">
                  Kg
                </span>
                <span aria-hidden />
                {sets.map((set, number) => {
                  const name = `serie ${number + 1} de ${exercise}`
                  const update = (changes: Partial<SetDraft>) =>
                    change(
                      index,
                      sets.map((other, at) => (at === number ? { ...other, ...changes } : other)),
                    )
                  return (
                    <div key={number} className="contents">
                      <span className="text-sm text-ink-soft">Serie {number + 1}</span>
                      <input
                        aria-label={`Repeticiones, ${name}`}
                        inputMode="numeric"
                        pattern="[0-9]{1,4}"
                        title="Un número entero"
                        className={INPUT}
                        value={set.reps}
                        onChange={(event) => update({ reps: event.target.value })}
                      />
                      <input
                        aria-label={`Kg, ${name}`}
                        // Text, not a number input: a phone in Spanish types a decimal comma.
                        inputMode="decimal"
                        pattern="[0-9]{1,4}([.,][0-9]{1,2})?"
                        title="Kilos, con hasta dos decimales"
                        className={INPUT}
                        value={set.load}
                        onChange={(event) => update({ load: event.target.value })}
                      />
                      <IconButton
                        label={`Quitar ${name}`}
                        onClick={() => change(index, sets.toSpliced(number, 1))}
                      >
                        <X className="size-5" aria-hidden />
                      </IconButton>
                    </div>
                  )
                })}
              </div>
            )}
            <Button
              variant="quiet"
              size="sm"
              className="mt-2"
              aria-label={`Añadir serie a ${exercise}`}
              // A new set repeats the one before, which is what usually comes next.
              onClick={() => change(index, [...sets, sets.at(-1) ?? { reps: '', load: '' }])}
            >
              <Plus className="size-4" aria-hidden />
              Añadir serie
            </Button>
          </fieldset>
        )
      })}
    </div>
  )
}
