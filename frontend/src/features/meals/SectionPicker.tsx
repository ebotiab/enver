// Which section of the supermarket a thing goes in. Remembered by its name, so it holds for
// every recipe and week from now on; never guessed.
import { Check } from 'lucide-react'

import { $api, type ShoppingSection } from '../../api/client'
import { cx } from '../../lib/cx'

type Props = {
  /** The thing's name as the list shows it. */
  name: string
  current: number | null
  sections: readonly ShoppingSection[]
  onDone: () => void
}

export function SectionPicker({ name, current, sections, onDone }: Props) {
  const assign = $api.useMutation('put', '/api/shopping-sections/assignments')
  const options = [
    ...sections.map((section) => ({ id: section.id as number | null, label: section.name })),
    { id: null, label: 'Sin sección' },
  ]

  return (
    <div className="grid gap-3">
      <p className="text-ink-soft">
        Se recuerda para «{name}» en todas las semanas y recetas, y en lo que añadas a mano.
      </p>
      <fieldset className="m-0 grid min-w-0 gap-1 border-0 p-0">
        <legend className="sr-only">Sección de {name}</legend>
        {options.map((option) => {
          const chosen = option.id === current
          return (
            <button
              key={option.id ?? 'none'}
              type="button"
              aria-pressed={chosen}
              disabled={assign.isPending}
              onClick={() =>
                chosen
                  ? onDone()
                  : assign.mutate({ body: { name, section_id: option.id } }, { onSuccess: onDone })
              }
              className={cx(
                'flex min-h-11 items-center justify-between gap-3 rounded-xl px-3 py-2 text-left hover:bg-accent-soft',
                chosen && 'bg-accent-soft font-medium',
              )}
            >
              {option.label}
              {chosen && <Check className="size-5 text-accent" aria-hidden />}
            </button>
          )
        })}
      </fieldset>
    </div>
  )
}
