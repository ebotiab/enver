import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import type { CatalogExercise } from '../../api/client'
import {
  EQUIPMENT,
  MUSCLES,
  linkedExercise,
  motionPictures,
  nearest,
  plain,
  search,
  thumbnail,
  type Equipment,
  type Muscle,
} from './catalog'

/** The real catalog, as the API serves it: the search must order it as the backend does. */
const catalog = JSON.parse(
  readFileSync(new URL('../../../../backend/src/enver/exercises.json', import.meta.url), 'utf8'),
) as CatalogExercise[]

function exercise(id: string, name: string, changes: Partial<CatalogExercise> = {}) {
  return {
    id,
    name,
    name_en: id.replaceAll('_', ' '),
    primary_muscles: ['pecho'],
    secondary_muscles: [],
    equipment: 'barra',
    level: 'principiante',
    category: 'fuerza',
    images: [`/exercises/${id}/0.webp`, `/exercises/${id}/1.webp`],
    steps: ['Uno.', 'Dos.'],
    common_rank: null,
    ...changes,
  } satisfies CatalogExercise
}

/** The cases the backend's search is checked with too (tests/test_exercise_catalog.py). */
const { cases } = JSON.parse(
  readFileSync(new URL('../../../../backend/tests/exercise_search.json', import.meta.url), 'utf8'),
) as { cases: { text: string; muscle?: Muscle; equipment?: Equipment; first: string[] }[] }

const names = (found: CatalogExercise[]) => found.map((one) => one.name)

describe('searching the exercise catalog', () => {
  it('ignores case, accents and hyphens, in Spanish and in English', () => {
    expect(plain('Jalón al PECHO')).toBe('jalon al pecho')
    expect(names(search(catalog, 'PRESS DE BANCA')).slice(0, 1)).toEqual(['Press de banca'])
    const pulldowns = names(search(catalog, 'JALON'))
    expect(pulldowns[0]).toMatch(/^Jalón/)
    expect(pulldowns.every((name) => plain(name).includes('jalon'))).toBe(true)
    expect(search(catalog, 'pull-up').map((one) => one.id)).toEqual(
      search(catalog, 'pullup').map((one) => one.id),
    )
    expect(search(catalog, 'bench press').map((one) => one.id)).toContain('Dumbbell_Bench_Press')
  })

  it('shows first what the backend shows first: the common exercise', () => {
    for (const { text, muscle, equipment, first } of cases) {
      const found = search(catalog, text, muscle, equipment).slice(0, first.length)
      // The case goes with the ids, so that a failure says which one.
      expect({ text, muscle, equipment, first: found.map((one) => one.id) }).toEqual({
        text,
        muscle,
        equipment,
        first,
      })
    }
  })

  it('finds the same with a word in the singular or the plural', () => {
    for (const [one, many] of [
      ['abdominal', 'abdominales'],
      ['mancuerna', 'mancuernas'],
      ['talón', 'talones'],
      ['pared', 'paredes'],
      ['hombro', 'hombros'],
    ] as const) {
      expect(search(catalog, one).map((e) => e.id)).toEqual(search(catalog, many).map((e) => e.id))
    }
    // A muscle shows its basic exercises first, whether or not the name says the word.
    const abs = search(catalog, 'abdominales').slice(0, 3)
    expect(abs.every((one) => one.common_rank !== null)).toBe(true)
    expect(abs.every((one) => one.primary_muscles.includes('abdominales'))).toBe(true)
  })

  it('does not take a word that is no plural for one', () => {
    // "pies" is not "pie" (which "pierna" holds); "tríceps" and "press" are not plurals.
    expect(
      search(catalog, 'pies').every((one) => plain(one.name + one.name_en).includes('pies')),
    ).toBe(true)
    expect(
      search(catalog, 'press').every((one) => /press/.test(plain(one.name + one.name_en))),
    ).toBe(true)
    expect(
      search(catalog, 'triceps').every(
        (one) =>
          /triceps/.test(plain(one.name + one.name_en)) || one.primary_muscles.includes('tríceps'),
      ),
    ).toBe(true)
  })

  it('puts the likeliest exercise first, as the backend does', () => {
    // Every word must be in the name; then a name that starts with the text, a common exercise
    // (the most common first), a strength exercise before a stretch, a beginner's before an
    // expert's and the plainer (shorter) name.
    expect(search(catalog, 'press banca')[0]?.id).toBe('Barbell_Bench_Press_-_Medium_Grip')
    expect(names(search(catalog, 'press banca').slice(0, 3))).toEqual([
      'Press de banca',
      'Press de banca con mancuernas',
      'Press de banca agarre cerrado',
    ])
    expect(names(search(catalog, 'sentadilla').slice(0, 3))).toEqual([
      'Sentadilla con barra',
      'Sentadilla búlgara con mancuernas',
      'Sentadilla goblet',
    ])
    expect(names(search(catalog, 'plancha'))).toEqual([
      'Plancha',
      'Plancha lateral',
      'Plancha con elevación de pierna',
      'Flexión con plancha lateral',
      'Elevación de cadera en plancha (butt-ups)',
    ])
  })

  it('filters by a muscle, main or secondary, with the main ones first', () => {
    const chest = search(catalog, '', 'pecho')
    expect(chest.length).toBeGreaterThan(0)
    expect(
      chest.every((one) => [...one.primary_muscles, ...one.secondary_muscles].includes('pecho')),
    ).toBe(true)
    const firstSecondary = chest.findIndex((one) => !one.primary_muscles.includes('pecho'))
    expect(chest.slice(firstSecondary).every((one) => !one.primary_muscles.includes('pecho'))).toBe(
      true,
    )
  })

  it('filters by equipment, counting an exercise without any as one of body weight', () => {
    const few = [
      exercise('Push_Up', 'Flexiones', { equipment: null }),
      exercise('Dips', 'Fondos', { equipment: 'peso corporal' }),
      exercise('Bench', 'Press de banca'),
    ]
    expect(names(search(few, '', undefined, 'peso corporal'))).toEqual(['Fondos', 'Flexiones'])
    expect(names(search(few, 'press', undefined, 'peso corporal'))).toEqual([])
    expect(names(search(few, '', 'pecho', 'barra'))).toEqual(['Press de banca'])
  })

  it('offers every muscle and every kind of equipment of the catalog as a filter', () => {
    const muscles = new Set(catalog.flatMap((one) => [...one.primary_muscles]))
    const kit = new Set(catalog.map((one) => one.equipment ?? 'peso corporal'))
    expect(new Set(MUSCLES)).toEqual(muscles)
    expect(new Set(EQUIPMENT)).toEqual(kit)
  })
})

describe('a picture for an exercise', () => {
  it('shows the movement, the last picture, which says more than where it starts', () => {
    expect(thumbnail(exercise('Plank', 'Plancha'))).toBe('/exercises/Plank/1.webp')
    expect(thumbnail(exercise('One', 'Uno', { images: ['/exercises/One/0.webp'] }))).toBe(
      '/exercises/One/0.webp',
    )
    expect(thumbnail(exercise('None', 'Nada', { images: [] }))).toBeNull()
  })
})

describe('the pictures of how an exercise moves', () => {
  it('alternates its two pictures, in the catalog order', () => {
    expect(motionPictures(exercise('Plank', 'Plancha'))).toEqual([
      '/exercises/Plank/0.webp',
      '/exercises/Plank/1.webp',
    ])
  })

  it('shows one when there is only one, or both are the same', () => {
    const one = exercise('One', 'Uno', { images: ['/exercises/One/0.webp'] })
    expect(motionPictures(one)).toEqual(['/exercises/One/0.webp'])
    expect(motionPictures(exercise('The_Straddle', 'Apertura'))).toEqual([
      '/exercises/The_Straddle/0.webp',
    ])
    expect(motionPictures(exercise('None', 'Nada', { images: [] }))).toEqual([])
  })

  it('knows every exercise whose two pictures are the same file', () => {
    const root = new URL('../../../public/', import.meta.url)
    const same = catalog
      .filter((one) => one.images.length === 2)
      .filter((one) => {
        const [first, second] = one.images.map((path) => readFileSync(new URL(`.${path}`, root)))
        return first !== undefined && second !== undefined && first.equals(second)
      })
      .map((one) => one.id)
    expect(same.length).toBeGreaterThan(0)
    for (const id of same) {
      const found = catalog.find((one) => one.id === id)
      expect(found && motionPictures(found)).toHaveLength(1)
    }
    const alternating = catalog.filter((one) => motionPictures(one).length === 1)
    expect(alternating.map((one) => one.id).sort()).toEqual(same.sort())
  })

  it('finds the exercise a routine links to, or none', () => {
    const plank = exercise('Plank', 'Plancha')
    expect(linkedExercise([plank], 'Plank')).toBe(plank)
    expect(linkedExercise([plank], 'Other')).toBeUndefined()
    expect(linkedExercise([plank], null)).toBeUndefined()
    expect(linkedExercise(undefined, 'Plank')).toBeUndefined()
  })
})

describe('an exercise of the catalog like one written by hand', () => {
  it('finds the same name written another way', () => {
    expect(nearest(catalog, 'plancha')?.id).toBe('Plank')
    // Without the small words, in another order, without accents or with one letter off.
    expect(nearest(catalog, 'Press banca')?.id).toBe('Barbell_Bench_Press_-_Medium_Grip')
    expect(nearest(catalog, 'Puente de gluteo')?.id).toBe('Butt_Lift_Bridge')
    expect(nearest(catalog, 'Sentadilla a cajón')?.id).toBe('Box_Squat')
    expect(nearest(catalog, 'Goblet squat')?.id).toBe('Goblet_Squat')
    expect(nearest(catalog, 'Elevacion lateral con mancuernas')?.id).toBe('Side_Lateral_Raise')
    expect(nearest(catalog, 'Sentadila goblet')?.id).toBe('Goblet_Squat')
    // An exercise added to the source (issue 131).
    expect(nearest(catalog, 'Caminar')?.id).toBe('Enver_Walking')
  })

  it('never takes one word for another of the catalog', () => {
    // A letter or two that make another exercise: a band is not a bar, nor declined inclined.
    expect(nearest(catalog, 'Curl de bíceps con banda')).toBeNull()
    expect(nearest(catalog, 'Buenos días con banda')).toBeNull()
    expect(nearest(catalog, 'Crunch inclinado')).toBeNull()
    expect(nearest(catalog, 'Estiramiento de abductores tumbado')).toBeNull()
    expect(nearest(catalog, 'Aperturas en banco declinado con mancuernas')).toBeNull()
    expect(nearest(catalog, 'Abductores en máquina')?.id).toBe('Thigh_Abductor')
  })

  it('offers nothing when only a word is shared', () => {
    expect(nearest(catalog, 'Remo')).toBeNull()
    expect(nearest(catalog, 'Press militar')).toBeNull()
    expect(nearest(catalog, 'Sentadilla')).toBeNull()
    expect(nearest(catalog, 'Isométrico en pared')).toBeNull()
    // "Correr o caminar por montaña" shares one word only.
    expect(nearest(catalog, 'Correr')).toBeNull()
    expect(nearest(catalog, '')).toBeNull()
    expect(nearest(catalog, 'de')).toBeNull()
  })
})
