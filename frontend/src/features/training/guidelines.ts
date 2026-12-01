// Guidelines: what someone was told to keep in mind while training. They are notes to have in
// view: nothing here pauses, blocks or changes a routine.
import type { Guideline, Routine } from '../../api/client'
import { formatDayMonth } from '../../lib/dates'

type Dated = Pick<Guideline, 'starts_on' | 'ends_on'>

/** Whether it applies on `day`: from its first day to its last, or with no end. */
export function appliesOn(guideline: Dated, day: string): boolean {
  return guideline.starts_on <= day && (guideline.ends_on === null || day <= guideline.ends_on)
}

/**
 * The guidelines to see when logging a workout of a routine on a day: only those about that
 * routine. One about another routine never reaches it, and a general one is seen in the week.
 */
export function forRoutine<G extends Dated & Pick<Guideline, 'routine_ids'>>(
  guidelines: G[],
  routineId: number | null,
  day: string,
): G[] {
  if (routineId === null) return []
  return guidelines.filter(
    (guideline) => (guideline.routine_ids ?? []).includes(routineId) && appliesOn(guideline, day),
  )
}

/** "Desde 20 nov hasta 18 dic", "Desde 20 nov, hasta nuevo aviso". */
export function periodLabel(guideline: Dated, reference?: string): string {
  const from = `Desde ${formatDayMonth(guideline.starts_on, reference)}`
  return guideline.ends_on === null
    ? `${from}, hasta nuevo aviso`
    : `${from} hasta ${formatDayMonth(guideline.ends_on, reference)}`
}

/** "Para Fuerza de pierna y Movilidad", or "Para todo el entrenamiento" when about none. */
export function routinesLabel(
  guideline: Pick<Guideline, 'routine_ids'>,
  routines: Pick<Routine, 'id' | 'name'>[],
): string {
  const names = (guideline.routine_ids ?? []).flatMap((id) => {
    const routine = routines.find((candidate) => candidate.id === id)
    return routine ? [routine.name] : []
  })
  if (names.length === 0) return 'Para todo el entrenamiento'
  const last = names.pop()
  return `Para ${names.length ? `${names.join(', ')} y ${last}` : last}`
}
