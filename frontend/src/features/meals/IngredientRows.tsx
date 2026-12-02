import { Plus, X } from 'lucide-react'

import { cx } from '../../lib/cx'
import { Button, IconButton } from '../../ui/Button'
import { draftProblem, ingredientDraft, type IngredientDraft } from './recipes'

type Props = {
  rows: IngredientDraft[]
  onChange: (rows: IngredientDraft[]) => void
  /** Mark the rows that cannot be saved (after a first attempt, not while typing). */
  showProblems: boolean
  /** The ingredients (default) or what stretches the recipe when it falls short. */
  kind?: 'ingredients' | 'stretch'
}

const WORDS = {
  ingredients: {
    legend: 'Ingredientes',
    help: 'Las cantidades son para una ración. Sin cantidad, es al gusto.',
    // A masculine noun: "Cantidad del ingrediente 1", "Quitar el ingrediente 1".
    item: 'ingrediente',
    add: 'Añadir ingrediente',
    max: 60,
  },
  stretch: {
    legend: 'Si se queda corta',
    help: 'Lo que añadir, de lo que sueles tener en casa, para una ración más. No va a la lista de la compra.',
    item: 'añadido',
    add: 'Añadir algo para ampliarla',
    max: 20,
  },
} as const

// Name, quantity, unit and the button that removes the row: one line, also on a phone.
const COLUMNS =
  'grid grid-cols-[minmax(0,1fr)_4rem_4rem_2.5rem] items-center gap-1.5 sm:grid-cols-[minmax(0,1fr)_6rem_6rem_2.5rem] sm:gap-2'
const CONTROL =
  'w-full min-w-0 rounded-xl border border-line bg-surface px-2.5 py-2.5 text-base text-ink placeholder:text-ink-faint focus:border-accent aria-invalid:border-danger'

/** The ingredients of a recipe as editable rows. Quantities are for one serving. */
export function IngredientRows({ rows, onChange, showProblems, kind = 'ingredients' }: Props) {
  const words = WORDS[kind]
  const Item = words.item[0]!.toUpperCase() + words.item.slice(1)
  const change = (id: number, fields: Partial<IngredientDraft>) =>
    onChange(rows.map((row) => (row.id === id ? { ...row, ...fields } : row)))
  const nextId = Math.max(-1, ...rows.map((row) => row.id)) + 1
  const problems = showProblems && rows.some((row) => draftProblem(row) !== null)

  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1.5 text-sm font-medium text-ink-soft">{words.legend}</legend>
      <p className="text-sm text-ink-soft">{words.help}</p>
      {rows.length > 0 && (
        // The inputs carry their own names; these headers are for the eye.
        <div aria-hidden className={cx(COLUMNS, 'px-0.5 text-xs text-ink-soft')}>
          <span>{Item}</span>
          <span>Cantidad</span>
          <span>Unidad</span>
        </div>
      )}
      {rows.map((row, index) => {
        const problem = showProblems ? draftProblem(row) : null
        const number = index + 1
        return (
          <div key={row.id} className={COLUMNS}>
            <input
              aria-label={`${Item} ${number}`}
              aria-invalid={problem === 'name'}
              maxLength={120}
              value={row.name}
              onChange={(event) => change(row.id, { name: event.target.value })}
              className={CONTROL}
            />
            <input
              aria-label={`Cantidad del ${words.item} ${number}`}
              aria-invalid={problem === 'quantity'}
              inputMode="decimal"
              value={row.quantity}
              onChange={(event) => change(row.id, { quantity: event.target.value })}
              className={CONTROL}
            />
            <input
              aria-label={`Unidad del ${words.item} ${number}`}
              maxLength={20}
              autoCapitalize="none"
              value={row.unit}
              onChange={(event) => change(row.id, { unit: event.target.value })}
              className={CONTROL}
            />
            <IconButton
              label={`Quitar el ${words.item} ${number}`}
              onClick={() => onChange(rows.filter((other) => other.id !== row.id))}
            >
              <X className="size-5" aria-hidden />
            </IconButton>
          </div>
        )
      })}
      {problems && (
        <p role="alert" className="text-sm text-danger">
          Revisa los {words.item}s marcados: falta el nombre o la cantidad no es un número, como 80
          o 1,5.
        </p>
      )}
      <Button
        variant="outline"
        className="justify-self-start"
        disabled={rows.length >= words.max}
        onClick={() => onChange([...rows, ingredientDraft(nextId)])}
      >
        <Plus className="size-5" aria-hidden />
        {words.add}
      </Button>
    </fieldset>
  )
}
