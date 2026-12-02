// The size of one's serving: the words around the factor the profile suggests. The formula is the
// API's (`backend/src/enver/portions.py`); this only says it.
import type { PortionSuggestion, Profile } from '../../api/client'
import { formatNumber } from '../../lib/money'

export const SEX_LABELS = { female: 'Mujer', male: 'Hombre' } as const satisfies Record<
  NonNullable<Profile['sex']>,
  string
>

export const ACTIVITY_LABELS = {
  sedentary: 'Sedentaria: casi todo el día sentado',
  light: 'Ligera: deporte 1 a 3 días por semana',
  moderate: 'Moderada: deporte 3 a 5 días por semana',
  active: 'Alta: deporte 6 o 7 días por semana',
  very_active: 'Muy alta: trabajo físico o dos sesiones al día',
} as const satisfies Record<NonNullable<Profile['activity_level']>, string>

const MISSING_LABELS = {
  weight: 'un peso apuntado en Entreno',
  height: 'tu altura',
  birth_year: 'tu año de nacimiento',
  sex: 'el sexo',
  activity_level: 'tu nivel de actividad',
} as const satisfies Record<PortionSuggestion['missing'][number], string>

/** "1,2 raciones" / "1 ración". */
export function servingsText(factor: number): string {
  return `${formatNumber(factor)} ${factor === 1 ? 'ración' : 'raciones'}`
}

/** "tu altura, el sexo y tu nivel de actividad". */
export function missingText(missing: PortionSuggestion['missing']): string {
  const names = missing.map((name) => MISSING_LABELS[name])
  if (names.length <= 1) return names.join('')
  return `${names.slice(0, -1).join(', ')} y ${names.at(-1)}`
}

/** "2.556": kcal as they are read in Spanish. */
export function kcalText(kcal: number): string {
  return new Intl.NumberFormat('es-ES', { useGrouping: true }).format(kcal)
}

/** The whole reasoning of a suggestion, step by step, with the person's numbers. */
export function suggestionSteps(portion: PortionSuggestion): string[] {
  if (portion.suggested == null || portion.resting_kcal == null || portion.daily_kcal == null)
    return []
  return [
    `En reposo gastarías unas ${kcalText(portion.resting_kcal)} kcal al día, según tu peso, altura, edad y sexo (fórmula de Mifflin-St Jeor).`,
    `Con tu nivel de actividad, unas ${kcalText(portion.daily_kcal)} kcal al día.`,
    `Una ración de receta se toma como la parte de alguien que come unas ${kcalText(portion.reference_kcal)} kcal al día (la referencia de las etiquetas). ${kcalText(portion.daily_kcal)} entre ${kcalText(portion.reference_kcal)}, redondeado: ${formatNumber(portion.suggested)}.`,
  ]
}
