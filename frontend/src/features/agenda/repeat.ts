// How often a task repeats, in the words the agenda uses.
import type { Task } from '../../api/client'

export type Repeat = NonNullable<Task['repeat']>

export const REPEAT_OPTIONS: readonly { value: Repeat; label: string }[] = [
  { value: 'weekly', label: 'Cada semana' },
  { value: 'monthly', label: 'Cada mes' },
  { value: 'yearly', label: 'Cada año' },
]

/** "Cada mes", or nothing for a task that does not repeat. */
export function repeatLabel(repeat: Task['repeat']): string {
  return REPEAT_OPTIONS.find((option) => option.value === repeat)?.label ?? ''
}

/**
 * What the form says under the repetition, when the date makes it worth saying: a task of the
 * 29th to the 31st does not fit every month (nor the 29th of February every year).
 */
export function repeatNote(repeat: Repeat | '', due: string): string {
  const day = Number(due.slice(8, 10))
  if (repeat === 'monthly' && day > 28) {
    return `Los meses sin día ${day}, cae en su último día.`
  }
  if (repeat === 'yearly' && due.slice(5, 10) === '02-29') {
    return 'Los años sin 29 de febrero, cae el 28.'
  }
  return ''
}
