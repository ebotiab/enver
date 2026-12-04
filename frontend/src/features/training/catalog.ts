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

const VOWELS = 'aeiou'
/** Shortest stem a plural may be cut down to: "pies" is no plural of "pie", which "pierna" holds. */
const MIN_STEM = 4
/**
 * Words of a muscle's or a piece of equipment's name that name nothing alone ("media" of
 * "espalda media", "corporal" of "peso corporal"), so a search for them is not one for the group.
 */
const GENERIC: ReadonlySet<string> = new Set(['media', 'medicinal', 'corporal', 'otro', 'peso'])

/**
 * What a Spanish plural may be a plural of: "abdominales" → "abdominal", "talones" → "talon",
 * "mancuernas" → "mancuerna", for a stem of four letters at least. Nothing for a word that is no
 * plural: "press", "triceps" (no vowel before the "s"), "pies", "res" (too short).
 */
function stems(word: string): string[] {
  const found: string[] = []
  if (word.endsWith('es') && word.length - 2 >= MIN_STEM && !VOWELS.includes(word.at(-3)!))
    found.push(word.slice(0, -2))
  if (word.endsWith('s') && word.length - 1 >= MIN_STEM && VOWELS.includes(word.at(-2)!))
    found.push(word.slice(0, -1))
  return found
}

/** The word and what it may be the plural of: any of them in a name is a hit. */
function forms(word: string): string[] {
  return [word, ...stems(word)]
}

/** The word without its plural, to compare a typed word with a muscle's or a kit's name. */
function singular(word: string): string {
  return stems(word)[0] ?? word
}

/**
 * The words of the muscles an exercise mainly works and of the equipment it uses, in the
 * singular: typing one is asking for the group ("abdominales", "gemelo", "mancuernas").
 */
const GROUPS = new WeakMap<CatalogExercise, Set<string>>()

function groupWords(exercise: CatalogExercise): Set<string> {
  let found = GROUPS.get(exercise)
  if (!found) {
    const phrases = [
      ...exercise.primary_muscles,
      ...(exercise.equipment ? [exercise.equipment] : []),
    ]
    found = new Set(
      phrases
        .flatMap((phrase) => folded(phrase).split(/\s+/))
        .filter((word) => word.length >= 3 && !GENERIC.has(word))
        .map(singular),
    )
    GROUPS.set(exercise, found)
  }
  return found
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

type Rank = [number, number, number, number, number, number, number, string]

/** Where an exercise that is not a common one goes: after all of those. */
const UNCOMMON = 1_000_000

function compare(a: Rank, b: Rank): number {
  for (let index = 0; index < a.length; index++) {
    if (a[index]! < b[index]!) return -1
    if (a[index]! > b[index]!) return 1
  }
  return 0
}

/**
 * The exercises that match every word of `text` (ignoring case, accents and hyphens), that work
 * `muscle` (as a main or a secondary one) and use `equipment` (an exercise without any counts as
 * one of "peso corporal"). A word matches a Spanish or English name that contains it or, if it is
 * a plural, what it is the plural of ("abdominales" finds "abdominal", "talones" finds "talón";
 * `stems`), and a muscle the exercise mainly works or the equipment it uses, in the singular or
 * the plural ("gemelos", "mancuerna"). The likeliest first: a name whose first word starts with
 * the text's (or an exercise of the muscle or equipment the text names), then one with a word
 * that does; a main muscle before a secondary one; a common exercise before the rest, the most
 * common first (`common_rank`: "press" gives the bench press); strength before stretching; a
 * beginner's before an expert's; a name in the plural before one in the singular ("Elevación de
 * talones" before "Toques de talón"); then the plainer, shorter name. backend/tests/exercise_search.json holds the cases that both
 * this and the backend's search must give.
 */
export function search(
  catalog: readonly CatalogExercise[],
  text: string,
  muscle?: Muscle,
  equipment?: Equipment,
): CatalogExercise[] {
  const query = folded(text).trim()
  const words = query.split(/\s+/).filter(Boolean)
  const wordForms = words.map(forms)

  function wanted(exercise: CatalogExercise): boolean {
    const names = folded(`${exercise.name} ${exercise.name_en}`)
    const group = groupWords(exercise)
    return (
      words.every(
        (word, index) =>
          wordForms[index]!.some((form) => names.includes(form)) || group.has(singular(word)),
      ) &&
      (muscle === undefined ||
        exercise.primary_muscles.includes(muscle) ||
        exercise.secondary_muscles.includes(muscle)) &&
      (equipment === undefined || (exercise.equipment ?? 'peso corporal') === equipment)
    )
  }

  function rank(exercise: CatalogExercise): Rank {
    const name = folded(exercise.name)
    const parts = name.split(/\s+/).filter(Boolean)
    const first = wordForms[0] ?? []
    const startsLikeText = (part: string) => first.some((form) => part.startsWith(form))
    let byText = 2
    if (
      words.length === 0 ||
      (parts[0] !== undefined && startsLikeText(parts[0])) ||
      groupWords(exercise).has(singular(words[0]!))
    )
      byText = 0
    else if (parts.some(startsLikeText)) byText = 1
    // Names say "talones" more than "talón": the plural first, whichever number was typed.
    const stem = words.length > 0 ? singular(words[0]!) : ''
    const byNumber = parts.some(
      (part) => part.startsWith(`${stem}s`) || part.startsWith(`${stem}es`),
    )
      ? 0
      : 1
    const byMuscle = muscle !== undefined && !exercise.primary_muscles.includes(muscle) ? 1 : 0
    return [
      byText,
      byMuscle,
      exercise.common_rank ?? UNCOMMON,
      CATEGORY_ORDER[exercise.category],
      LEVEL_ORDER[exercise.level],
      byNumber,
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

/** A name reduced to what tells it apart: plain, its words without the small ones, sorted. */
function words(name: string): string[] {
  return plain(name)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word && !SMALL_WORDS.has(word))
    .sort()
}

/** Whether two words differ by one letter at most (a change, an extra or a missing one). */
function oneLetterOff(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index)
  for (let i = 1; i <= a.length; i++) {
    const current = [i]
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      current[j] = Math.min(previous[j]! + 1, current[j - 1]! + 1, previous[j - 1]! + cost)
    }
    previous = current
  }
  return previous[b.length]! <= 1
}

type Keyed = {
  /** Each exercise with the words of its two names, in the order of a search. */
  exercises: { exercise: CatalogExercise; names: string[][] }[]
  /** Every word of every name: a word written by hand that is one of these is meant. */
  vocabulary: Set<string>
  /** What `nearest` found for each name already asked. */
  found: Map<string, CatalogExercise | null>
}

/** Worked out once per catalog, so that typing in a form with many exercises stays quick. */
const KEYED = new WeakMap<readonly CatalogExercise[], Keyed>()

function keyed(catalog: readonly CatalogExercise[]): Keyed {
  let known = KEYED.get(catalog)
  if (!known) {
    const exercises = search(catalog, '').map((exercise) => ({
      exercise,
      names: [words(exercise.name), words(exercise.name_en)],
    }))
    const vocabulary = new Set(exercises.flatMap(({ names }) => names.flat()))
    known = { exercises, vocabulary, found: new Map() }
    KEYED.set(catalog, known)
  }
  return known
}

/**
 * Whether a word written by hand is a word of the catalog written another way: its plural or
 * singular, or one letter off in a long word that is no word of the catalog itself ("banda" is
 * not "barra", nor "abductores" "aductores").
 */
function alike(mine: string, theirs: string, vocabulary: Set<string>): boolean {
  const [short, long] = mine.length <= theirs.length ? [mine, theirs] : [theirs, mine]
  if (long === `${short}s` || long === `${short}es`) return true
  return mine.length >= 5 && !vocabulary.has(mine) && oneLetterOff(mine, theirs)
}

/** How many words of `mine` are `theirs` written another way, or null if they are not alike. */
function differences(mine: string[], theirs: string[], vocabulary: Set<string>): number | null {
  if (mine.length !== theirs.length) return null
  const left = [...mine]
  const right: string[] = []
  for (const word of theirs) {
    const index = left.indexOf(word)
    if (index === -1) right.push(word)
    else left.splice(index, 1)
  }
  const [a, b] = left
  const [c, d] = right
  if (a === undefined || c === undefined) return 0
  if (b === undefined || d === undefined)
    return left.length === 1 && alike(a, c, vocabulary) ? 1 : null
  if (left.length > 2) return null
  const close =
    (alike(a, c, vocabulary) && alike(b, d, vocabulary)) ||
    (alike(a, d, vocabulary) && alike(b, c, vocabulary))
  return close ? 2 : null
}

/**
 * The exercise of the catalog whose name, in Spanish or in English, is the one written by hand
 * written another way: the same words but for the small ones, in any order, without accents,
 * with one or two words in plural or singular or one letter off (`alike`). Sharing a word is not
 * enough: "Remo" is no exercise. Null when there is none; of several, the closest, and of those
 * the one a search would show first. Remembered per catalog and name.
 */
export function nearest(catalog: readonly CatalogExercise[], name: string): CatalogExercise | null {
  const wanted = words(name)
  if (wanted.length === 0) return null
  const known = keyed(catalog)
  const asked = wanted.join(' ')
  const remembered = known.found.get(asked)
  if (remembered !== undefined) return remembered
  let best: CatalogExercise | null = null
  let fewest = Infinity
  for (const { exercise, names } of known.exercises) {
    for (const other of names) {
      const found = differences(wanted, other, known.vocabulary)
      if (found !== null && found < fewest) {
        best = exercise
        fewest = found
      }
    }
    if (fewest === 0) break
  }
  known.found.set(asked, best)
  return best
}

/** "espalda media" → "Espalda media": a filter as it reads on its button. */
export function label(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/**
 * The exercises whose two pictures are the same photograph (docs/exercise-catalog.md): showing
 * them one after the other would look like nothing happens.
 */
const SAME_PICTURES: ReadonlySet<string> = new Set([
  'Brachialis-SMR',
  'One_Arm_Against_Wall',
  'Reverse_Grip_Bent-Over_Rows',
  'Seated_Floor_Hamstring_Stretch',
  'Standing_Hamstring_and_Calf_Stretch',
  'The_Straddle',
])

/**
 * The pictures that show how an exercise moves, in the catalog's order: two to alternate, or
 * one when there is only one worth showing. They are never called start and end: in a few the
 * first is the end of the movement.
 */
export function motionPictures(exercise: CatalogExercise): string[] {
  const pictures = [...new Set(exercise.images)].slice(0, 2)
  return SAME_PICTURES.has(exercise.id) ? pictures.slice(0, 1) : pictures
}

/** The exercise of the catalog a routine's exercise is linked to, if the catalog has it. */
export function linkedExercise(
  catalog: readonly CatalogExercise[] | undefined,
  catalogId: string | null | undefined,
): CatalogExercise | undefined {
  if (!catalogId || !catalog) return undefined
  return catalog.find((exercise) => exercise.id === catalogId)
}
