// Finding an exercise of the catalog (GET /api/exercises) while a routine is edited: the search,
// its filters, the picture that stands for an exercise and the one like a name written by hand.
// Plain logic; ExercisePicker.tsx and ExerciseEditor.tsx draw it.
//
// The search behaves as the backend's (`exercises.search` in backend/src/enver/exercises.py), so
// that a person and an agent find the same exercise first: change both together.
import type { CatalogExercise } from '../../api/client'

export type Muscle = CatalogExercise['primary_muscles'][number]
export type Equipment = NonNullable<CatalogExercise['equipment']>

/** The muscles a person can filter by, the most trained first. */
export const MUSCLES: readonly Muscle[] = [
  'pecho',
  'dorsales',
  'hombros',
  'bíceps',
  'tríceps',
  'cuádriceps',
  'isquiotibiales',
  'glúteos',
  'gemelos',
  'abdominales',
  'lumbares',
  'espalda media',
  'trapecios',
  'antebrazos',
  'aductores',
  'abductores',
  'cuello',
]

/** The equipment a person can filter by, the most common first. */
export const EQUIPMENT: readonly Equipment[] = [
  'peso corporal',
  'mancuernas',
  'barra',
  'máquina',
  'polea',
  'kettlebell',
  'bandas elásticas',
  'barra Z',
  'balón medicinal',
  'fitball',
  'rodillo de espuma',
  'otro',
]

/** What a search compares: lowercase, without accents. */
export function plain(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{Mn}/gu, '')
}

/** `plain`, and without hyphens: "pull-up", "pull up" and "pullup" all find "Pullups". */
function folded(text: string): string {
  return plain(text).replaceAll('-', '')
}

/** Which kinds of exercise a routine is usually built from come first in a search. */
const CATEGORY_ORDER: Record<CatalogExercise['category'], number> = {
  fuerza: 0,
  powerlifting: 1,
  halterofilia: 2,
  pliometría: 3,
  strongman: 4,
  cardio: 5,
  estiramientos: 6,
}
const LEVEL_ORDER: Record<CatalogExercise['level'], number> = {
  principiante: 0,
  intermedio: 1,
  avanzado: 2,
}

type Rank = [number, number, number, number, number, string]

function compare(a: Rank, b: Rank): number {
  for (let index = 0; index < a.length; index++) {
    if (a[index]! < b[index]!) return -1
    if (a[index]! > b[index]!) return 1
  }
  return 0
}

/**
 * The exercises whose Spanish or English name contains every word of `text` (ignoring case,
 * accents and hyphens), that work `muscle` (as a main or a secondary one) and use `equipment`
 * (an exercise without any counts as one of "peso corporal"). The likeliest first: a name that
 * starts with the text, then one with a word that does; a main muscle before a secondary one;
 * strength before stretching; a beginner's before an expert's; then the plainer, shorter name.
 */
export function search(
  catalog: readonly CatalogExercise[],
  text: string,
  muscle?: Muscle,
  equipment?: Equipment,
): CatalogExercise[] {
  const query = folded(text).trim()
  const words = query.split(/\s+/).filter(Boolean)

  function wanted(exercise: CatalogExercise): boolean {
    const names = folded(`${exercise.name} ${exercise.name_en}`)
    return (
      words.every((word) => names.includes(word)) &&
      (muscle === undefined ||
        exercise.primary_muscles.includes(muscle) ||
        exercise.secondary_muscles.includes(muscle)) &&
      (equipment === undefined || (exercise.equipment ?? 'peso corporal') === equipment)
    )
  }

  function rank(exercise: CatalogExercise): Rank {
    const name = folded(exercise.name)
    let byText = 2
    if (words.length === 0 || name.startsWith(query)) byText = 0
    else if (name.split(/\s+/).some((part) => part.startsWith(words[0]!))) byText = 1
    const byMuscle = muscle !== undefined && !exercise.primary_muscles.includes(muscle) ? 1 : 0
    return [
      byText,
      byMuscle,
      CATEGORY_ORDER[exercise.category],
      LEVEL_ORDER[exercise.level],
      name.length,
      name,
    ]
  }

  return catalog
    .filter(wanted)
    .map((exercise) => ({ exercise, rank: rank(exercise) }))
    .sort((a, b) => compare(a.rank, b.rank))
    .map(({ exercise }) => exercise)
}

/**
 * The picture that stands for an exercise: the last one, the movement, which says more than
 * where it starts (a plank starts kneeling). The source's pictures are 3:2, some 2:3: every
 * frame that shows one is 4:3 and covered, so a list keeps its rhythm.
 */
export function thumbnail(exercise: CatalogExercise): string | null {
  return exercise.images.at(-1) ?? null
}

/** Words that do not tell two exercises apart: "press banca" is "press de banca". */
const SMALL_WORDS = new Set([
  'a',
  'al',
  'con',
  'de',
  'del',
  'el',
  'en',
  'la',
  'las',
  'los',
  'para',
  'por',
  'y',
  'and',
  'of',
  'on',
  'the',
  'to',
  'with',
])

/** A name reduced to what tells it apart: plain, its words without the small ones, in order. */
function key(name: string): string {
  return plain(name)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word && !SMALL_WORDS.has(word))
    .sort()
    .join(' ')
}

/** How many letters to change, add or remove to turn one text into another, up to `limit + 1`. */
function distance(a: string, b: string, limit: number): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index)
  for (let i = 1; i <= a.length; i++) {
    const current = [i]
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      current[j] = Math.min(previous[j]! + 1, current[j - 1]! + 1, previous[j - 1]! + cost)
    }
    previous = current
  }
  return previous[b.length]!
}

/** Each exercise with its names' keys, in the order of a search: worked out once per catalog. */
const KEYED = new WeakMap<
  readonly CatalogExercise[],
  { exercise: CatalogExercise; keys: string[] }[]
>()

function keyed(catalog: readonly CatalogExercise[]) {
  let found = KEYED.get(catalog)
  if (!found) {
    found = search(catalog, '').map((exercise) => ({
      exercise,
      keys: [key(exercise.name), key(exercise.name_en)],
    }))
    KEYED.set(catalog, found)
  }
  return found
}

/**
 * The exercise of the catalog whose name, in Spanish or in English, is the one written by hand
 * written another way: the same words but for the small ones, in any order, without accents, or
 * one letter off (two in a long name). Sharing a word is not enough: "Remo" is no exercise.
 * Null when there is none; of several, the one a search would show first.
 */
export function nearest(catalog: readonly CatalogExercise[], name: string): CatalogExercise | null {
  const wanted = key(name)
  if (!wanted) return null
  const limit = wanted.length < 5 ? 0 : wanted.length < 10 ? 1 : 2
  let best: CatalogExercise | null = null
  let bestDistance = limit + 1
  for (const { exercise, keys } of keyed(catalog)) {
    for (const other of keys) {
      const found = distance(wanted, other, limit)
      if (found < bestDistance) {
        best = exercise
        bestDistance = found
      }
    }
    if (bestDistance === 0) break
  }
  return best
}

/** "espalda media" → "Espalda media": a filter as it reads on its button. */
export function label(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}
