// Choosing an exercise of a routine from the catalog: a few letters, a filter or two, a picture.
// Before anything is typed, the common exercises, to choose without typing. Or the name as typed,
// for an exercise the catalog does not have.
//
// It is made for a phone held in one hand, with the keyboard up: the field, with the way to close
// it, stays at the very top; the filters take one row until one is opened; the first results come
// right under them; "use it as typed" waits after the third result, never at the end of a list.
import { BicepsFlexed, ChevronDown, CircleX, Dumbbell, PenLine, Search, X } from 'lucide-react'
import { Fragment, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'

import type { CatalogExercise } from '../../api/client'
import { cx } from '../../lib/cx'
import { Button, IconButton } from '../../ui/Button'
import { Loading, LoadError } from '../../ui/Page'
import { Sheet } from '../../ui/Sheet'
import { EQUIPMENT, label, MUSCLES, search, type Equipment, type Muscle } from './catalog'
import { ExercisePicture } from './ExercisePicture'
import { useCatalog } from './useCatalog'

/** How many results show at once: the pictures of a few rows, not of the whole catalog. */
const PAGE = 30
/** After how many results "use it as typed" goes: in reach, under the likeliest ones. */
const OWN_AFTER = 3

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
      <Picker initial={initial} onPick={onPick} onOwn={onOwn} onClose={onClose} />
    </Sheet>
  )
}

function Picker({ initial, onPick, onOwn, onClose }: Omit<Props, 'open'>) {
  const catalog = useCatalog()
  const [text, setText] = useState(initial)
  const [muscle, setMuscle] = useState<Muscle>()
  const [equipment, setEquipment] = useState<Equipment>()
  const [shown, setShown] = useState(PAGE)
  const field = useRef<HTMLInputElement>(null)
  const selected = useRef(false)
  const root = useRef<HTMLDivElement>(null)
  // Whether the sheet is scrolled: a line under the field then marks where the results go under.
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const sheet = root.current?.closest('dialog')
    if (!sheet) return
    const update = () => setScrolled(sheet.scrollTop > 0)
    sheet.addEventListener('scroll', update, { passive: true })
    return () => sheet.removeEventListener('scroll', update)
  }, [])
  const typed = text.trim()
  const filtered = muscle !== undefined || equipment !== undefined
  const found = useMemo(() => {
    if (!catalog.data) return []
    const all = search(catalog.data, typed, muscle, equipment)
    if (typed !== '' || filtered) return all
    // Nothing asked yet: the common exercises, to choose by their picture without typing (all
    // of them, in a search's order, from a catalog kept from before they were marked).
    const common = all.filter((exercise) => exercise.common_rank)
    return common.length > 0 ? common : all
  }, [catalog.data, typed, muscle, equipment, filtered])
  const visible = found.slice(0, shown)

  const own = typed !== '' && (
    <Button variant="outline" className="w-full min-w-0 justify-start" onClick={() => onOwn(typed)}>
      <PenLine className="size-5 shrink-0" aria-hidden />
      <span className="min-w-0 truncate">Usar «{typed}» tal cual</span>
    </Button>
  )

  return (
    // One column that never grows wider than the sheet, whatever is typed.
    <div ref={root} className="grid grid-cols-[minmax(0,1fr)] gap-3">
      {/* The field and the way out stay at the top while everything else scrolls under them. */}
      <div
        className={cx(
          'sticky top-0 z-10 -mx-5 -mt-3 flex items-center gap-1 border-b bg-surface px-5 pt-3 pb-1 sm:-mx-6 sm:px-6',
          scrolled ? 'border-line' : 'border-transparent',
        )}
      >
        <div className="relative min-w-0 flex-1">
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
            // The sheet focuses it as it opens, within the tap: a phone shows its keyboard.
            data-autofocus
            ref={field}
            value={text}
            onFocus={(event) => {
              // The name it opened with is selected, to be replaced; coming back to it later
              // (after a filter), the text stays, to go on typing.
              if (selected.current) return
              selected.current = true
              event.currentTarget.select()
            }}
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
            className="w-full rounded-xl border border-line bg-surface py-2.5 pr-11 pl-10 text-base text-ink placeholder:text-ink-faint focus:border-accent [&::-webkit-search-cancel-button]:hidden"
          />
          {text !== '' && (
            <IconButton
              label="Borrar la búsqueda"
              className="absolute top-1/2 right-0.5 -translate-y-1/2"
              onClick={(event) => {
                setText('')
                setShown(PAGE)
                // Back to the field, to type again.
                event.currentTarget.parentElement?.querySelector('input')?.focus()
              }}
            >
              <CircleX className="size-5" aria-hidden />
            </IconButton>
          )}
        </div>
        <IconButton label="Cerrar" onClick={onClose} className="-mr-2">
          <X className="size-5" aria-hidden />
        </IconButton>
      </div>

      <Filters
        muscle={muscle}
        equipment={equipment}
        onMuscle={(value) => {
          setMuscle(value)
          setShown(PAGE)
          // Back to the field, to keep typing.
          field.current?.focus()
        }}
        onEquipment={(value) => {
          setEquipment(value)
          setShown(PAGE)
          field.current?.focus()
        }}
      />

      {catalog.isLoadingError ? (
        <LoadError retry={() => void catalog.refetch()} />
      ) : !catalog.data ? (
        <Loading />
      ) : found.length === 0 ? (
        <>
          <p className="py-2 text-center text-ink-soft">Nada así en el catálogo.</p>
          {own}
        </>
      ) : (
        <>
          <ul aria-label="Ejercicios del catálogo" className="-mx-2 grid min-w-0 gap-1">
            {visible.map((exercise, index) => (
              <Fragment key={exercise.id}>
                <li className="min-w-0">
                  <Result exercise={exercise} onPick={() => onPick(exercise)} />
                </li>
                {own && index === Math.min(OWN_AFTER, visible.length) - 1 && (
                  // Not a result: read as the button it is, between them.
                  <li role="none" className="min-w-0 px-2 py-1">
                    {own}
                  </li>
                )}
              </Fragment>
            ))}
          </ul>
          {found.length > shown && (
            <Button variant="quiet" onClick={() => setShown((count) => count + PAGE)}>
              Ver más ({found.length - shown})
            </Button>
          )}
        </>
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
      className="flex w-full min-w-0 items-center gap-3 rounded-xl p-2 text-left transition-colors hover:bg-accent-soft"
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

type FiltersProps = {
  muscle: Muscle | undefined
  equipment: Equipment | undefined
  onMuscle: (value: Muscle | undefined) => void
  onEquipment: (value: Equipment | undefined) => void
}

/**
 * The two filters as two chips in one row: each opens its options under it (one at a time), and
 * shows what was chosen, with a ✕ that drops it in one tap. Choosing closes the options.
 */
function Filters({ muscle, equipment, onMuscle, onEquipment }: FiltersProps) {
  const [opened, setOpened] = useState<'muscle' | 'equipment' | null>(null)
  const options = useId()
  return (
    <div className="grid min-w-0 gap-2">
      <div className="flex min-w-0 gap-2">
        <Toggle
          name="Músculo"
          icon={<BicepsFlexed className="size-5 shrink-0" aria-hidden />}
          value={muscle}
          controls={options}
          expanded={opened === 'muscle'}
          onClick={() => setOpened(opened === 'muscle' ? null : 'muscle')}
          onClear={() => onMuscle(undefined)}
        />
        <Toggle
          name="Material"
          icon={<Dumbbell className="size-5 shrink-0" aria-hidden />}
          value={equipment}
          controls={options}
          expanded={opened === 'equipment'}
          onClick={() => setOpened(opened === 'equipment' ? null : 'equipment')}
          onClear={() => onEquipment(undefined)}
        />
      </div>
      {opened === 'muscle' && (
        <Options
          id={options}
          name="Músculo"
          options={MUSCLES}
          value={muscle}
          onChange={(value) => {
            onMuscle(value)
            setOpened(null)
          }}
        />
      )}
      {opened === 'equipment' && (
        <Options
          id={options}
          name="Material"
          options={EQUIPMENT}
          value={equipment}
          onChange={(value) => {
            onEquipment(value)
            setOpened(null)
          }}
        />
      )}
    </div>
  )
}

const CHIP = 'inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3.5 text-sm'
const CHOSEN = 'border-accent bg-accent font-medium text-on-accent'
const NOT_CHOSEN = 'border-line text-ink hover:border-ink-faint'

type ToggleProps = {
  name: string
  icon: ReactNode
  value: string | undefined
  /** The id of the options it opens. */
  controls: string
  expanded: boolean
  onClick: () => void
  /** Drops what was chosen. */
  onClear: () => void
}

function Toggle({ name, icon, value, controls, expanded, onClick, onClear }: ToggleProps) {
  const toggle = (
    <button
      type="button"
      aria-expanded={expanded}
      aria-controls={controls}
      aria-label={value ? `${name}: ${label(value)}` : name}
      onClick={onClick}
      // Two long choices share the row: each may shrink and cut its text, never push it wider.
      className={
        value
          ? 'inline-flex min-h-10 min-w-0 flex-1 items-center gap-1.5 text-sm'
          : cx(CHIP, NOT_CHOSEN, 'max-w-fit min-w-0 flex-1 shrink')
      }
    >
      {icon}
      <span className="min-w-0 truncate">{value ? label(value) : name}</span>
      {/* Chosen, its ✕ says enough, and its name gets the room. */}
      {!value && (
        <ChevronDown
          className={cx('size-4 shrink-0 transition-transform', expanded && 'rotate-180')}
          aria-hidden
        />
      )}
    </button>
  )
  if (!value) return toggle
  // Chosen: the chip and, inside its outline, a ✕ that drops the choice in one tap.
  return (
    <span className={cx(CHIP, CHOSEN, 'max-w-fit min-w-0 flex-1 shrink gap-0 pr-0')}>
      {toggle}
      <button
        type="button"
        aria-label={`Quitar ${label(value)}`}
        title={`Quitar ${label(value)}`}
        onClick={onClear}
        className="inline-flex size-10 shrink-0 items-center justify-center rounded-full hover:opacity-80"
      >
        <X className="size-4" aria-hidden />
      </button>
    </span>
  )
}

type OptionsProps<T extends string> = {
  id: string
  name: string
  options: readonly T[]
  value: T | undefined
  onChange: (value: T | undefined) => void
}

/** A filter's options: a row that scrolls sideways on a phone and wraps on a wide screen. */
function Options<T extends string>({ id, name, options, value, onChange }: OptionsProps<T>) {
  const row = useRef<HTMLFieldSetElement>(null)
  // Opened again, the row starts where the chosen option is, not at its first one.
  useEffect(() => {
    row.current
      ?.querySelector('[aria-pressed="true"]')
      ?.scrollIntoView({ inline: 'center', block: 'nearest' })
  }, [])
  return (
    // A fieldset grows to fit its content unless told otherwise (min-w-0): this row scrolls.
    <fieldset
      ref={row}
      id={id}
      className="-mx-5 flex min-w-0 gap-2 overflow-x-auto px-5 [scrollbar-width:none] sm:-mx-6 sm:flex-wrap sm:px-6"
    >
      <legend className="sr-only">{name}</legend>
      {options.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={value === option}
          onClick={() => onChange(value === option ? undefined : option)}
          className={cx(CHIP, 'shrink-0 whitespace-nowrap', value === option ? CHOSEN : NOT_CHOSEN)}
        >
          {label(option)}
        </button>
      ))}
    </fieldset>
  )
}
