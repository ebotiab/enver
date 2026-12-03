// Choosing an exercise of a routine from the catalog: a few letters, a filter or two, a picture.
// Or the name as typed, for an exercise the catalog does not have.
import { BicepsFlexed, Dumbbell, PenLine, Search } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'

import type { CatalogExercise } from '../../api/client'
import { Button } from '../../ui/Button'
import { Loading, LoadError } from '../../ui/Page'
import { Sheet } from '../../ui/Sheet'
import { EQUIPMENT, label, MUSCLES, search, type Equipment, type Muscle } from './catalog'
import { ExercisePicture } from './ExercisePicture'
import { useCatalog } from './useCatalog'

/** How many results show at once: the pictures of a few rows, not of the whole catalog. */
const PAGE = 30

type Props = {
  open: boolean
  /** What the search starts with: the exercise's name, if it has one. */
  initial: string
  onPick: (exercise: CatalogExercise) => void
  /** An exercise of one's own, by the name typed. */
  onOwn: (name: string) => void
  onClose: () => void
}

export function ExercisePicker({ open, initial, onPick, onOwn, onClose }: Props) {
  return (
    <Sheet open={open} onClose={onClose} title="Elegir ejercicio" tall>
      <Picker initial={initial} onPick={onPick} onOwn={onOwn} />
    </Sheet>
  )
}

function Picker({ initial, onPick, onOwn }: Omit<Props, 'open' | 'onClose'>) {
  const catalog = useCatalog()
  const [text, setText] = useState(initial)
  const [muscle, setMuscle] = useState<Muscle>()
  const [equipment, setEquipment] = useState<Equipment>()
  const [shown, setShown] = useState(PAGE)
  const field = useRef<HTMLInputElement>(null)
  // The sheet opens (and focuses its first button) after this mounts: the field takes it back,
  // so that the keyboard is up at once to type.
  useEffect(() => {
    const frame = requestAnimationFrame(() => field.current?.focus())
    return () => cancelAnimationFrame(frame)
  }, [])
  const typed = text.trim()
  const asking = typed !== '' || muscle !== undefined || equipment !== undefined
  const found = useMemo(
    () => (catalog.data && asking ? search(catalog.data, typed, muscle, equipment) : []),
    [catalog.data, asking, typed, muscle, equipment],
  )

  return (
    <div className="grid gap-3">
      <div className="grid gap-2">
        {/* The field stays at the top while the filters and the results scroll under it. */}
        <div className="sticky top-0 z-10 -mx-5 -mt-2 bg-surface px-5 pt-2 pb-1 sm:-mx-6 sm:px-6">
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-ink-faint"
              aria-hidden
            />
            <input
              type="search"
              aria-label="Buscar ejercicio"
              placeholder="Press, sentadilla, curl…"
              enterKeyHint="search"
              autoComplete="off"
              maxLength={120}
              ref={field}
              value={text}
              onFocus={(event) => event.currentTarget.select()}
              onChange={(event) => {
                setText(event.target.value)
                setShown(PAGE)
              }}
              onKeyDown={(event) => {
                // The search is inside the routine's form: Enter only puts the keyboard away.
                if (event.key === 'Enter') {
                  event.preventDefault()
                  event.currentTarget.blur()
                }
              }}
              className="w-full rounded-xl border border-line bg-surface py-2.5 pr-3 pl-10 text-base text-ink placeholder:text-ink-faint focus:border-accent"
            />
          </div>
        </div>
        <Chips
          name="Músculo"
          icon={<BicepsFlexed className="size-5" aria-hidden />}
          options={MUSCLES}
          value={muscle}
          onChange={(value) => {
            setMuscle(value)
            setShown(PAGE)
          }}
        />
        <Chips
          name="Material"
          icon={<Dumbbell className="size-5" aria-hidden />}
          options={EQUIPMENT}
          value={equipment}
          onChange={(value) => {
            setEquipment(value)
            setShown(PAGE)
          }}
        />
      </div>

      {catalog.isLoadingError ? (
        <LoadError retry={() => void catalog.refetch()} />
      ) : !catalog.data ? (
        <Loading />
      ) : (
        asking &&
        (found.length === 0 ? (
          <p className="py-2 text-center text-ink-soft">Nada así en el catálogo.</p>
        ) : (
          <>
            <ul aria-label="Ejercicios del catálogo" className="-mx-2 grid gap-1">
              {found.slice(0, shown).map((exercise) => (
                <li key={exercise.id}>
                  <Result exercise={exercise} onPick={() => onPick(exercise)} />
                </li>
              ))}
            </ul>
            {found.length > shown && (
              <Button variant="quiet" onClick={() => setShown((count) => count + PAGE)}>
                Ver más ({found.length - shown})
              </Button>
            )}
          </>
        ))
      )}

      {/* After the results, so that the first of them stay where a keyboard does not reach. */}
      {typed !== '' && (
        <Button variant="outline" className="justify-start" onClick={() => onOwn(typed)}>
          <PenLine className="size-5 shrink-0" aria-hidden />
          <span className="truncate">Usar «{typed}» tal cual</span>
        </Button>
      )}
    </div>
  )
}

function Result({ exercise, onPick }: { exercise: CatalogExercise; onPick: () => void }) {
  const muscle = exercise.primary_muscles[0]
  const kit = exercise.equipment ?? 'peso corporal'
  return (
    <button
      type="button"
      aria-label={exercise.name}
      onClick={onPick}
      className="flex w-full items-center gap-3 rounded-xl p-2 text-left transition-colors hover:bg-accent-soft"
    >
      <ExercisePicture exercise={exercise} />
      <span className="grid min-w-0 gap-0.5">
        <span className="leading-snug font-medium break-words">{exercise.name}</span>
        <span className="text-sm text-ink-soft">
          {muscle ? `${label(muscle)} · ${kit}` : label(kit)}
        </span>
      </span>
    </button>
  )
}

type ChipsProps<T extends string> = {
  name: string
  icon: ReactNode
  options: readonly T[]
  value: T | undefined
  onChange: (value: T | undefined) => void
}

/**
 * One filter as a row of buttons that scrolls sideways on a phone (and wraps where a mouse could
 * not scroll it): one chosen at most, tap again to drop it.
 */
function Chips<T extends string>({ name, icon, options, value, onChange }: ChipsProps<T>) {
  return (
    // A fieldset grows to fit its content unless told otherwise (min-w-0): this row scrolls.
    <fieldset className="-mx-5 flex min-w-0 items-center gap-2 overflow-x-auto px-5 [scrollbar-width:none] sm:-mx-6 sm:flex-wrap sm:px-6">
      <legend className="sr-only">{name}</legend>
      <span className="shrink-0 text-ink-faint" title={name}>
        {icon}
      </span>
      {options.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={value === option}
          onClick={() => onChange(value === option ? undefined : option)}
          className={
            value === option
              ? 'min-h-10 shrink-0 rounded-full border border-accent bg-accent px-3.5 text-sm font-medium whitespace-nowrap text-on-accent'
              : 'min-h-10 shrink-0 rounded-full border border-line px-3.5 text-sm whitespace-nowrap text-ink hover:border-ink-faint'
          }
        >
          {label(option)}
        </button>
      ))}
    </fieldset>
  )
}
