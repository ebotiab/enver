// The sets of the exercise on screen in the guided workout: each one with its reps and load already
// filled in, ticked with one tap, and corrected only if needed with − and + or by typing. A set with
// nothing to count (a hold of 40 s, no load) is only ticked, unless the person asks for the boxes.
// Until the last session is known the boxes show "…" and cannot be used: a number corrected then
// would start from one that is not the right one. Ticking works all the same.
import { Check, Minus, Plus, Trophy } from 'lucide-react'
import { useState } from 'react'

import { cx } from '../../lib/cx'
import { Button, IconButton } from '../../ui/Button'
import { cleanKg, cleanReps, isBest, stepped, type SetDraft } from './progress'

/** One tap of − or +. */
const REPS_STEP = 1
const KG_STEP = 2.5

type Props = {
  sets: SetDraft[]
  /** What the plan says for each set, shown when there is nothing to count ("40 s"). */
  planned: string
  done: number
  /** The heaviest load in the exercise's history: a set above it is a new best. */
  best: number | null
  /** The last session is still on its way. */
  waiting: boolean
  onTick: (number: number) => void
  onEdit: (number: number, change: Partial<SetDraft>) => void
  onAdd: () => void
}

// The two boxes of a set stand a little apart, so that the + of one is not taken for the − of the
// other.
const ROW = 'grid grid-cols-[2.75rem_1fr_1fr] items-center gap-x-4'

export function GuidedSets({ sets, planned, done, best, waiting, onTick, onEdit, onAdd }: Props) {
  const nothingToCount = sets.every((set) => set.reps === '' && set.load === '')
  const [counting, setCounting] = useState(false)
  const boxes = waiting || counting || !nothingToCount
  // Once a number is written, the boxes stay even if every one is emptied again.
  const edit = (number: number, change: Partial<SetDraft>) => {
    setCounting(true)
    onEdit(number, change)
  }

  return (
    <div className="grid gap-1.5">
      {boxes && (
        <div aria-hidden className={cx(ROW, 'text-sm font-medium text-ink-soft')}>
          <span />
          <span className="text-center">Reps</span>
          <span className="text-center">Kg</span>
        </div>
      )}
      <ol aria-label="Series" className="grid gap-1.5">
        {sets.map((set, place) => {
          const number = place + 1
          const ticked = number <= done
          const name = `serie ${number}`
          return (
            <li
              key={number}
              className={ROW}
              // The next set to do is scrolled into view above the bar at the bottom, which
              // tells its height in --guided-bar (GuidedWorkout.tsx).
              data-next-set={number === done + 1 ? '' : undefined}
              style={{ scrollMarginBottom: 'calc(var(--guided-bar, 0px) + 0.75rem)' }}
            >
              <button
                type="button"
                aria-label={`Serie ${number}`}
                aria-pressed={ticked}
                onClick={() => onTick(number)}
                className={cx(
                  'flex size-11 items-center justify-center rounded-full border-2 text-xl font-semibold tabular-nums transition-colors',
                  ticked
                    ? 'border-accent bg-accent text-on-accent'
                    : 'border-line hover:border-accent',
                )}
              >
                {ticked ? <Check className="size-6" strokeWidth={3} aria-hidden /> : number}
              </button>
              {!boxes ? (
                <span className="col-span-2 text-ink-soft">{planned}</span>
              ) : (
                <>
                  <Stepper
                    label={`Repeticiones, ${name}`}
                    less={`Restar una repetición, ${name}`}
                    more={`Sumar una repetición, ${name}`}
                    value={set.reps}
                    step={REPS_STEP}
                    inputMode="numeric"
                    clean={cleanReps}
                    waiting={waiting}
                    onChange={(reps) => edit(number, { reps })}
                  />
                  <Stepper
                    label={`Kg, ${name}`}
                    less={`Restar 2,5 kg, ${name}`}
                    more={`Sumar 2,5 kg, ${name}`}
                    value={set.load}
                    step={KG_STEP}
                    inputMode="decimal"
                    clean={cleanKg}
                    waiting={waiting}
                    onChange={(load) => edit(number, { load })}
                    best={!waiting && isBest(set.load, best)}
                  />
                </>
              )}
            </li>
          )
        })}
      </ol>
      <div className="flex flex-wrap gap-x-2">
        <Button variant="quiet" onClick={onAdd}>
          <Plus className="size-4" aria-hidden />
          Añadir serie
        </Button>
        {!boxes && (
          <Button variant="quiet" onClick={() => setCounting(true)}>
            Anotar repeticiones y kilos
          </Button>
        )}
      </div>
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
  waiting,
  best = false,
}: {
  label: string
  less: string
  more: string
  value: string
  step: number
  inputMode: 'numeric' | 'decimal'
  clean: (text: string) => string
  onChange: (value: string) => void
  waiting: boolean
  /** A new best: a small sign in the corner, which leaves the row's height as it is. */
  best?: boolean
}) {
  return (
    <div className="relative flex min-w-0 items-center rounded-xl border border-line bg-surface focus-within:border-accent">
      {best && (
        <span
          title="Mejor marca"
          className="absolute -top-2 left-1/2 flex size-5 -translate-x-1/2 items-center justify-center rounded-full bg-accent text-on-accent"
        >
          <Trophy className="size-3" aria-hidden />
          <span className="sr-only">Mejor marca</span>
        </span>
      )}
      <IconButton label={less} disabled={waiting} onClick={() => onChange(stepped(value, -step))}>
        <Minus className="size-4" aria-hidden />
      </IconButton>
      <input
        aria-label={label}
        // Text, not a number input: a phone in Spanish types a decimal comma.
        inputMode={inputMode}
        className="w-full min-w-0 bg-transparent py-2 text-center text-lg font-semibold tabular-nums text-ink outline-none placeholder:text-ink-faint"
        value={waiting ? '' : value}
        placeholder={waiting ? '…' : undefined}
        disabled={waiting}
        onChange={(event) => onChange(clean(event.target.value))}
      />
      <IconButton label={more} disabled={waiting} onClick={() => onChange(stepped(value, step))}>
        <Plus className="size-4" aria-hidden />
      </IconButton>
    </div>
  )
}
