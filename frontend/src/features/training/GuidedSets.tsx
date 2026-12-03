// The sets of the exercise on screen in the guided workout: each one with its reps and load already
// filled in, ticked with one tap, and corrected only if needed with − and + or by typing.
import { Check, Minus, Plus } from 'lucide-react'

import { cx } from '../../lib/cx'
import { Button, IconButton } from '../../ui/Button'
import { isBest, stepped, type SetDraft } from './progress'

/** One tap of − or +. */
const REPS_STEP = 1
const KG_STEP = 2.5

type Props = {
  sets: SetDraft[]
  done: number
  /** The heaviest load in the exercise's history: a set above it is a new best. */
  best: number | null
  onTick: (number: number) => void
  onEdit: (number: number, change: Partial<SetDraft>) => void
  onAdd: () => void
}

export function GuidedSets({ sets, done, best, onTick, onEdit, onAdd }: Props) {
  return (
    <div className="grid gap-2">
      <div
        aria-hidden
        className="grid grid-cols-[3.5rem_1fr_1fr] gap-2 text-sm font-medium text-ink-soft"
      >
        <span />
        <span className="text-center">Reps</span>
        <span className="text-center">Kg</span>
      </div>
      <ol aria-label="Series" className="grid gap-2">
        {sets.map((set, place) => {
          const number = place + 1
          const ticked = number <= done
          const name = `serie ${number}`
          return (
            <li key={number} className="grid grid-cols-[3.5rem_1fr_1fr] items-center gap-2">
              <button
                type="button"
                aria-label={`Serie ${number}`}
                aria-pressed={ticked}
                onClick={() => onTick(number)}
                className={cx(
                  'flex size-14 items-center justify-center rounded-full border-2 text-xl font-semibold tabular-nums transition-colors',
                  ticked
                    ? 'border-accent bg-accent text-on-accent'
                    : 'border-line hover:border-accent',
                )}
              >
                {ticked ? <Check className="size-6" strokeWidth={3} aria-hidden /> : number}
              </button>
              <Stepper
                label={`Repeticiones, ${name}`}
                less={`Restar una repetición, ${name}`}
                more={`Sumar una repetición, ${name}`}
                value={set.reps}
                step={REPS_STEP}
                inputMode="numeric"
                // Whole numbers only: a rep is not split.
                clean={(text) => text.replace(/\D/g, '')}
                onChange={(reps) => onEdit(number, { reps })}
              />
              <Stepper
                label={`Kg, ${name}`}
                less={`Restar 2,5 kg, ${name}`}
                more={`Sumar 2,5 kg, ${name}`}
                value={set.load}
                step={KG_STEP}
                inputMode="decimal"
                clean={(text) => text.replace(/[^\d.,]/g, '')}
                onChange={(load) => onEdit(number, { load })}
              />
              {isBest(set.load, best) && (
                <p className="col-span-2 col-start-2 text-sm font-medium text-accent">
                  Mejor marca
                </p>
              )}
            </li>
          )
        })}
      </ol>
      <Button variant="quiet" className="justify-self-start" onClick={onAdd}>
        <Plus className="size-4" aria-hidden />
        Añadir serie
      </Button>
    </div>
  )
}

function Stepper({
  label,
  less,
  more,
  value,
  step,
  inputMode,
  clean,
  onChange,
}: {
  label: string
  less: string
  more: string
  value: string
  step: number
  inputMode: 'numeric' | 'decimal'
  clean: (text: string) => string
  onChange: (value: string) => void
}) {
  return (
    <div className="flex min-w-0 items-center rounded-xl border border-line bg-surface focus-within:border-accent">
      <IconButton label={less} onClick={() => onChange(stepped(value, -step))}>
        <Minus className="size-4" aria-hidden />
      </IconButton>
      <input
        aria-label={label}
        // Text, not a number input: a phone in Spanish types a decimal comma.
        inputMode={inputMode}
        className="w-full min-w-0 bg-transparent py-2 text-center text-lg font-semibold tabular-nums text-ink outline-none"
        value={value}
        onChange={(event) => onChange(clean(event.target.value))}
      />
      <IconButton label={more} onClick={() => onChange(stepped(value, step))}>
        <Plus className="size-4" aria-hidden />
      </IconButton>
    </div>
  )
}
