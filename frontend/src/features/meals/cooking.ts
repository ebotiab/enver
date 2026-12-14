// Plain logic of cooking mode: the timers a step offers, the ingredients a step names and which
// later meals the same pot of food feeds. How long a timer has left is in `src/lib/countdown.ts`.
import type { Ingredient, Meal } from '../../api/client'
import { plain } from './recipes'
import { SLOTS } from './slots'

/** "10 minutos", "5 min", "10-15 minutos" (the longer one counts). Nothing else is a timer. */
const MINUTES = /(\d+)(?:\s*(?:-|–|a)\s*(\d+))?\s*(?:minutos?|mins?)(?![\p{L}])/giu

/** The minutes a step says, in the order it says them: one timer each. Never invents any. */
export function stepMinutes(step: string): number[] {
  return [...step.matchAll(MINUTES)]
    .map((match) => Number(match[2] ?? match[1]))
    .filter((minutes) => minutes > 0 && minutes <= 600)
}

/** A step cut where it says minutes, so that a view can make them stand out. */
export type StepPart = { text: string; minutes: boolean }

/**
 * The step as written, in pieces: the minutes a timer would count (the same ones as
 * `stepMinutes`) apart from the rest. Joined again, the pieces are the step.
 */
export function stepParts(step: string): StepPart[] {
  const parts: StepPart[] = []
  let from = 0
  for (const match of step.matchAll(MINUTES)) {
    const minutes = Number(match[2] ?? match[1])
    if (minutes <= 0 || minutes > 600) continue
    if (match.index > from) parts.push({ text: step.slice(from, match.index), minutes: false })
    parts.push({ text: match[0], minutes: true })
    from = match.index + match[0].length
  }
  if (from < step.length) parts.push({ text: step.slice(from), minutes: false })
  return parts
}

/**
 * The meals planned after `meal` that use the same recipe and are not prepared yet: what a pot
 * cooked for several days also covers. Only what is in `meals` (the week on screen) is looked at.
 */
export function followingMeals(meals: readonly Meal[], meal: Meal): Meal[] {
  if (meal.recipe_id == null) return []
  const place = (candidate: Pick<Meal, 'day' | 'slot'>) =>
    `${candidate.day}|${SLOTS.indexOf(candidate.slot)}`
  return meals
    .filter(
      (candidate) =>
        candidate.recipe_id === meal.recipe_id &&
        !candidate.prepared &&
        place(candidate) > place(meal),
    )
    .toSorted((a, b) => place(a).localeCompare(place(b)))
}

/** Words that never name an ingredient by themselves. */
const SMALL = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'un', 'una', 'con', 'en', 'y', 'a'])
const ARTICLES = new Set(['la', 'el', 'los', 'las'])

/** The words of a text: lower case, without accents or punctuation. */
function wordsOf(text: string): string[] {
  return plain(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
}

/** The same word, one or many: "tomate" and "tomates", "limón" and "limones". */
function sameWord(a: string, b: string): boolean {
  return a === b || a === `${b}s` || a === `${b}es` || b === `${a}s` || b === `${a}es`
}

/**
 * The words a step may call an ingredient by. `head` is its first word ("garbanzos" of
 * "Garbanzos cocidos"); `of` are the things it is made of ("pollo" of "Pechuga de pollo"), never
 * an adjective ("cocidos"), which other things share; `all` is every word that counts.
 */
function namesOf(name: string): { head: string | undefined; of: string[]; all: string[] } {
  const words = wordsOf(name)
  const all = words.filter((word) => !SMALL.has(word))
  const of: string[] = []
  for (let index = 0; index < words.length; index++) {
    if (words[index] !== 'de' && words[index] !== 'del') continue
    let next = index + 1
    while (ARTICLES.has(words[next] ?? '')) next += 1
    const word = words[next]
    if (word !== undefined && !SMALL.has(word)) of.push(word)
  }
  return { head: all[0], of, all }
}

/**
 * Which of the recipe's ingredients a step names, as their places in the list and in its order.
 * It only reads the step: an ingredient the step does not mention is never added, and a step that
 * names none gives none. "Pimiento rojo" written whole leaves "Pimiento verde" out; "pollo" means
 * "Pollo" before "Caldo de pollo", and "Pechuga de pollo" when nothing else is called that.
 */
export function stepIngredients(step: string, ingredients: readonly Ingredient[]): number[] {
  const said = wordsOf(step).filter((word) => !SMALL.has(word))
  const says = (word: string) => said.some((candidate) => sameWord(candidate, word))
  const names = ingredients.map((ingredient) => namesOf(ingredient.name))
  const found = new Set<number>()

  // A name of several words written whole: its words are spoken for.
  const taken: string[] = []
  names.forEach((name, index) => {
    if (name.all.length > 1 && name.all.every(says)) {
      found.add(index)
      taken.push(...name.all)
    }
  })

  for (const word of said) {
    if (taken.some((candidate) => sameWord(candidate, word))) continue
    const called = (pick: (name: (typeof names)[number]) => readonly (string | undefined)[]) =>
      names.flatMap((name, index) =>
        pick(name).some((candidate) => candidate !== undefined && sameWord(candidate, word))
          ? [index]
          : [],
      )
    const heads = called((name) => [name.head])
    for (const index of heads.length > 0 ? heads : called((name) => name.of)) found.add(index)
  }
  return [...found].toSorted((a, b) => a - b)
}

/** A timer of cooking mode: the step it belongs to (from 0) and when it ends (ms). */
export type RunningTimer = { key: string; step: number; endsAt: number }

/** `step-position`: one timer per time a step says minutes. */
export function timerKey(step: number, position: number): string {
  return `${step}-${position}`
}

/** The timers started, in the order of their steps. */
export function runningTimers(timers: Readonly<Record<string, number>>): RunningTimer[] {
  return Object.entries(timers)
    .map(([key, endsAt]) => ({ key, step: Number(key.split('-')[0]), endsAt }))
    .toSorted((a, b) => a.step - b.step || a.key.localeCompare(b.key))
}
