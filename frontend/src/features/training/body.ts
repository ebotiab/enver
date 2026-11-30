// Weight over time, in words: where it is now, how it has moved and how far the target is.
import type { Measurement } from '../../api/client'
import { formatDayMonth } from '../../lib/dates'
import { formatNumber } from '../../lib/money'

export type Weight = { day: string; kg: number }

/** The measurements that have a weight, in the order given (the API's: oldest first). */
export function weights(measurements: readonly Measurement[]): Weight[] {
  return measurements.flatMap((measurement) =>
    measurement.weight_kg == null ? [] : [{ day: measurement.day, kg: measurement.weight_kg }],
  )
}

/** "73,1 kg". */
export function formatKg(kg: number): string {
  return `${formatNumber(kg, 1)} kg`
}

/** The difference as it is shown, to one decimal: scales and people do not mean more. */
function tenths(kg: number): number {
  return Math.round(kg * 10) / 10
}

/** "0,8 kg menos que el 5 oct". Null with fewer than two weights: there is nothing to compare. */
export function weightChange(series: readonly Weight[], reference?: string): string | null {
  const first = series[0]
  const last = series.at(-1)
  if (!first || !last || series.length < 2) return null
  const since = formatDayMonth(first.day, reference)
  const change = tenths(last.kg - first.kg)
  if (change === 0) return `Igual que el ${since}`
  return `${formatKg(Math.abs(change))} ${change < 0 ? 'menos' : 'más'} que el ${since}`
}

/** "A 5,1 kg de tu objetivo de 68 kg". */
export function targetDistance(kg: number, target: number): string {
  const distance = Math.abs(tenths(kg - target))
  if (distance === 0) return `En tu objetivo de ${formatKg(target)}`
  return `A ${formatKg(distance)} de tu objetivo de ${formatKg(target)}`
}

/** "73,1 kg, cintura 84 cm": what a measurement holds, without its day or note. */
export function measurementDetail(measurement: Measurement): string {
  const parts: string[] = []
  if (measurement.weight_kg != null) parts.push(formatKg(measurement.weight_kg))
  if (measurement.waist_cm != null)
    parts.push(`cintura ${formatNumber(measurement.waist_cm, 1)} cm`)
  return parts.join(', ')
}
