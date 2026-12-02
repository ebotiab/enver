// What the assistant wrote down, said in a line each: the server lists what it saved (`changes`,
// never the model's words), and this words it the way the screens would.
import type { AssistantChange } from '../api/client'
import { SLOT_LABELS } from '../features/meals/slots'
import { formatRelativeDay, formatTime, today } from '../lib/dates'
import { formatMoney, formatNumber } from '../lib/money'
import type { AreaName } from './areas'

export type ChangeLine = {
  /** The area it went to, for its colour. */
  area: AreaName
  /** What it is: "Gasto", "Cita", "Cena". */
  kind: string
  /** What was saved: "Frutería · 12,00 € · Hoy". */
  text: string
}

const KINDS: Record<AssistantChange['kind'], { area: AreaName; kind: string }> = {
  expense: { area: 'money', kind: 'Gasto' },
  task: { area: 'agenda', kind: 'Tarea' },
  event: { area: 'agenda', kind: 'Cita' },
  meal: { area: 'meals', kind: 'Comida' },
  workout: { area: 'training', kind: 'Entreno' },
  weight: { area: 'training', kind: 'Peso' },
}

export function changeLine(
  change: AssistantChange,
  currency = 'EUR',
  reference: string = today(),
): ChangeLine {
  const { area, kind } = KINDS[change.kind]
  const day = change.day ? formatRelativeDay(change.day, reference) : null
  const parts: (string | null | false | undefined)[] = [change.title]
  switch (change.kind) {
    case 'expense':
      parts.push(change.amount_cents != null && formatMoney(change.amount_cents, currency), day)
      break
    case 'task':
      parts.push(day ?? 'Sin fecha')
      break
    case 'event':
      parts.push(day, change.time && formatTime(change.time))
      break
    case 'workout':
      parts.push(day, change.minutes != null && `${change.minutes} min`)
      break
    case 'weight':
      parts.push(change.weight_kg != null && `${formatNumber(change.weight_kg)} kg`, day)
      break
    default:
      parts.push(day)
  }
  return {
    area,
    // A meal is called by its slot: "Cena", not "Comida", which is also what lunch is called.
    kind: change.kind === 'meal' && change.slot ? SLOT_LABELS[change.slot] : kind,
    text: parts.filter(Boolean).join(' · '),
  }
}
