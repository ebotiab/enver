// The exercise catalog and its pictures: `make exercises`.
//
// Source: free-exercise-db (https://github.com/yuhonas/free-exercise-db), under the Unlicense,
// at the commit pinned below, so that running this again gives the same catalog.
// docs/exercise-catalog.md says where it comes from, what is known of the pictures' origin, and
// how to move to a newer commit.
//
// It writes:
// - backend/src/enver/exercises.json: one entry per exercise that has its two pictures, with
//   the source's id, the Spanish name from scripts/exercises-es.json, the English name, the
//   muscles, equipment, level and category in Spanish (the tables below), and how it is done in
//   2 to 4 short Spanish steps from scripts/exercises-steps-es.json, and, for the exercises
//   anyone does in a gym (scripts/exercises-common.json, by hand, the most common first), their
//   place in that list (`common_rank`, 1 the first), which puts them first in a search.
// - public/exercises/<id>/<n>.webp: the pictures, re-encoded by the Chrome Playwright uses
//   (as scripts/icons.mjs draws the icons), so that it needs no image library. Pictures already
//   there are kept; `--pictures` encodes them all again (see below).
//
// What it downloads is data, never code: two JSON files' worth of text and JPEG pictures, which
// Chrome decodes. Set FREE_EXERCISE_DB to a checkout of the source at the pinned commit to read
// it from disk instead of the network.
//
// The source lacks some very usual exercises (bodyweight ones above all). Those are written by
// hand in scripts/exercises-added.json, in the source's own shape, with their original pictures
// in scripts/exercises-added/<id>/ (SVG drawn for Enver, or a photograph whose licence allows
// it), so that regenerating never depends on another site. Their ids start with ADDED_PREFIX,
// which the source never uses, so that a newer source can never take one. Their pictures are
// named after their original (`<n>-<first 8 hex of its SHA-256>.webp`): a drawing that changes
// gets a new address, so no phone keeps showing the old one from its cache, and the catalog
// always names the picture of the original that is in the repository. Where each of their
// pictures comes from, its author and its licence are in docs/exercise-catalog.md.
import { createHash } from 'node:crypto'
import { access, link, mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

import { chromium } from '@playwright/test'

const COMMIT = 'f00c92c7dcf1216a928a52c3706c7ce8e2f71ed5'
const RAW = `https://raw.githubusercontent.com/yuhonas/free-exercise-db/${COMMIT}/`
const LOCAL = process.env.FREE_EXERCISE_DB

const PUBLIC = fileURLToPath(new URL('../public/', import.meta.url))
const ADDED_PICTURES = fileURLToPath(new URL('./exercises-added/', import.meta.url))
const ADDED_PREFIX = 'Enver_'
const ADDED = JSON.parse(
  await readFile(new URL('./exercises-added.json', import.meta.url), 'utf8'),
).exercises
const CATALOG = fileURLToPath(new URL('../../backend/src/enver/exercises.json', import.meta.url))
const NAMES = JSON.parse(await readFile(new URL('./exercises-es.json', import.meta.url), 'utf8'))
// How each exercise is done, written by hand in Spanish from the source's English steps and its
// two pictures (docs/exercise-catalog.md, "How it is done").
const STEPS = JSON.parse(
  await readFile(new URL('./exercises-steps-es.json', import.meta.url), 'utf8'),
)
// The exercises anyone does in a gym, the most common first: a search shows them first and the
// visor offers them before anything is typed (docs/exercise-catalog.md, "Common exercises").
const COMMON = JSON.parse(
  await readFile(new URL('./exercises-common.json', import.meta.url), 'utf8'),
)
if (new Set(COMMON).size !== COMMON.length) throw new Error('exercises-common.json repeats an id')
// A step is one short sentence: they are read on a phone, between sets.
const MIN_STEPS = 2
const MAX_STEPS = 4
const MAX_STEP_LENGTH = 110

// The pictures fit in this box, in pixels. The source's are mostly 850×567 photographs: at
// 680 wide a picture filling a phone's width (390 CSS pixels) still has 1.7 pixels
// for each, and the whole catalog stays under its 25 MB with room to spare.
const BOX = 680
// WebP quality (0 to 1) of Chrome's encoder.
const QUALITY = 0.4
const MAX_TOTAL_BYTES = 25_000_000

const MUSCLES = {
  abdominals: 'abdominales',
  abductors: 'abductores',
  adductors: 'aductores',
  biceps: 'bíceps',
  calves: 'gemelos',
  chest: 'pecho',
  forearms: 'antebrazos',
  glutes: 'glúteos',
  hamstrings: 'isquiotibiales',
  lats: 'dorsales',
  'lower back': 'lumbares',
  'middle back': 'espalda media',
  neck: 'cuello',
  quadriceps: 'cuádriceps',
  shoulders: 'hombros',
  traps: 'trapecios',
  triceps: 'tríceps',
}
const EQUIPMENT = {
  barbell: 'barra',
  bands: 'bandas elásticas',
  'body only': 'peso corporal',
  cable: 'polea',
  dumbbell: 'mancuernas',
  'e-z curl bar': 'barra Z',
  'exercise ball': 'fitball',
  'foam roll': 'rodillo de espuma',
  kettlebells: 'kettlebell',
  machine: 'máquina',
  'medicine ball': 'balón medicinal',
  other: 'otro',
}
const LEVELS = { beginner: 'principiante', intermediate: 'intermedio', expert: 'avanzado' }
const CATEGORIES = {
  cardio: 'cardio',
  'olympic weightlifting': 'halterofilia',
  plyometrics: 'pliometría',
  powerlifting: 'powerlifting',
  stretching: 'estiramientos',
  strength: 'fuerza',
  strongman: 'strongman',
}

/** An exercise's steps, as written; steps that break the rules above stop the script. */
function steps(id) {
  const written = STEPS[id]
  if (!Array.isArray(written)) throw new Error(`${id}: no steps in scripts/exercises-steps-es.json`)
  if (written.length < MIN_STEPS || written.length > MAX_STEPS)
    throw new Error(`${id}: ${written.length} steps, not ${MIN_STEPS} to ${MAX_STEPS}`)
  for (const step of written) {
    if (typeof step !== 'string' || step !== step.trim() || !step.endsWith('.'))
      throw new Error(`${id}: a step must be a sentence ending in a full stop: "${step}"`)
    if (step.length > MAX_STEP_LENGTH)
      throw new Error(`${id}: a step of ${step.length} characters (at most ${MAX_STEP_LENGTH})`)
  }
  if (new Set(written).size !== written.length) throw new Error(`${id}: a step said twice`)
  return written
}

/** One value through its table; a value the table does not have stops the script. */
function translate(table, value, what, id) {
  if (!Object.hasOwn(table, value)) throw new Error(`${id}: no Spanish for the ${what} "${value}"`)
  return table[value]
}

async function source(path) {
  if (LOCAL) return readFile(`${LOCAL}/${path}`)
  for (let attempt = 1; ; attempt++) {
    let failure
    try {
      const response = await fetch(RAW + path)
      if (response.ok) return Buffer.from(await response.arrayBuffer())
      failure = `HTTP ${response.status}`
    } catch (error) {
      failure = error.message
    }
    if (attempt === 4) throw new Error(`Could not download ${path}: ${failure}`)
    await new Promise((resolve) => setTimeout(resolve, 1000 * attempt))
  }
}

const present = (path) =>
  access(path).then(
    () => true,
    () => false,
  )

/** A download started ahead of its turn: its failure waits until it is awaited. */
function ahead(path) {
  const download = source(path)
  download.catch(() => {})
  return download
}

const exercises = JSON.parse((await source('dist/exercises.json')).toString('utf8'))
const taken = exercises.filter((e) => e.id.startsWith(ADDED_PREFIX)).map((e) => e.id)
if (taken.length) throw new Error(`The source uses ids of the added exercises: ${taken.join(', ')}`)
for (const e of ADDED) {
  if (!e.id.startsWith(ADDED_PREFIX))
    throw new Error(`${e.id}: an added id starts with ${ADDED_PREFIX}`)
  if (e.images.length === 0) throw new Error(`${e.id}: an added exercise without pictures`)
  for (const path of e.images)
    if (!path.startsWith(`${e.id}/`) || !(await present(`${ADDED_PICTURES}${path}`)))
      throw new Error(`${e.id}: no picture at scripts/exercises-added/${path}`)
  e.files = []
  for (const [n, path] of e.images.entries()) {
    const hash = createHash('sha256')
      .update(await readFile(`${ADDED_PICTURES}${path}`))
      .digest('hex')
    e.files.push(`${e.id}/${n}-${hash.slice(0, 8)}.webp`)
  }
}
if (new Set(ADDED.map((e) => e.id)).size !== ADDED.length)
  throw new Error('exercises-added.json repeats an id')
// Three exercises of the source have no pictures: the catalog is of exercises that can be seen.
const shown = [
  ...exercises.filter((e) => e.images.length > 0),
  ...ADDED.map((e) => ({ ...e, added: true })),
].sort((a, b) => (a.id < b.id ? -1 : 1))

/** Where an exercise's picture is under public/exercises/ (an added one's, after its original). */
const pictureFile = (e, n) => (e.added ? e.files[n] : `${e.id}/${n}.webp`)

const catalog = shown.map((e) => {
  if (!/^[A-Za-z0-9_-]+$/.test(e.id)) throw new Error(`An id this cannot name a file by: ${e.id}`)
  const name = NAMES[e.id]?.trim()
  if (!name) throw new Error(`${e.id}: no Spanish name in scripts/exercises-es.json`)
  return {
    id: e.id,
    name,
    name_en: e.name.trim(),
    primary_muscles: e.primaryMuscles.map((m) => translate(MUSCLES, m, 'muscle', e.id)),
    secondary_muscles: e.secondaryMuscles.map((m) => translate(MUSCLES, m, 'muscle', e.id)),
    equipment: e.equipment ? translate(EQUIPMENT, e.equipment, 'equipment', e.id) : null,
    level: translate(LEVELS, e.level, 'level', e.id),
    category: translate(CATEGORIES, e.category, 'category', e.id),
    images: e.images.map((_, n) => `/exercises/${pictureFile(e, n)}`),
    steps: steps(e.id),
    common_rank: COMMON.includes(e.id) ? COMMON.indexOf(e.id) + 1 : null,
  }
})
const uncommon = COMMON.filter((id) => !catalog.some((e) => e.id === id))
if (uncommon.length)
  throw new Error(`exercises-common.json has exercises not in the catalog: ${uncommon.join(', ')}`)
for (const [table, file] of [
  [NAMES, 'exercises-es.json'],
  [STEPS, 'exercises-steps-es.json'],
]) {
  const unused = Object.keys(table).filter((id) => !catalog.some((e) => e.id === id))
  if (unused.length)
    throw new Error(`${file} has exercises not in the catalog: ${unused.join(', ')}`)
}
// Routines link to the catalog by id: an id that goes away would leave their links pointing at
// nothing, so a newer source that drops one stops here (docs/exercise-catalog.md).
const previous = await readFile(CATALOG, 'utf8').then(JSON.parse, () => [])
const dropped = previous.map((e) => e.id).filter((id) => !catalog.some((e) => e.id === id))
if (dropped.length) throw new Error(`Exercises that would leave the catalog: ${dropped.join(', ')}`)

// The pictures are written to a folder of their own and take the place of public/exercises/ only
// when every one is there, and the catalog is written last: a run that fails halfway leaves the
// repository as it was. A picture already there is kept as it is (hard-linked into the new
// folder), so changing a Spanish name re-encodes nothing; `--pictures` encodes them all again
// (after changing BOX or QUALITY).
const REENCODE = process.argv.includes('--pictures')
const FINAL = `${PUBLIC}exercises`
const NEXT = `${PUBLIC}.exercises-next`
const OLD = `${PUBLIC}.exercises-old`

await rm(NEXT, { recursive: true, force: true })
// Where each picture's original is: the source's on the network (or FREE_EXERCISE_DB), an added
// exercise's in this repository.
const TYPES = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', svg: 'image/svg+xml' }
const pictures = shown.flatMap((e) =>
  e.images.map((path, n) => {
    const type = TYPES[path.split('.').pop().toLowerCase()]
    if (!type) throw new Error(`${e.id}: a picture this cannot read: ${path}`)
    const original = e.added
      ? () => readFile(`${ADDED_PICTURES}${path}`)
      : () => ahead(`exercises/${path}`)
    return { id: e.id, original, type, file: pictureFile(e, n) }
  }),
)
const missing = []
for (const picture of pictures) {
  await mkdir(`${NEXT}/${picture.id}`, { recursive: true })
  if (!REENCODE && (await present(`${FINAL}/${picture.file}`))) {
    await link(`${FINAL}/${picture.file}`, `${NEXT}/${picture.file}`)
  } else missing.push(picture)
}

if (missing.length) {
  const browser = await chromium.launch(
    process.env.ENVER_CHROME_PATH ? { executablePath: process.env.ENVER_CHROME_PATH } : {},
  )
  try {
    const page = await browser.newPage()
    /** An original (a JPEG of the source, an added SVG) as WebP, inside BOX, never enlarged. */
    const encode = (original, type) =>
      page.evaluate(
        async ({ data, type, box, quality }) => {
          const picture = new Image()
          picture.src = `data:${type};base64,${data}`
          await picture.decode()
          const scale = Math.min(1, box / picture.naturalWidth, box / picture.naturalHeight)
          const canvas = document.createElement('canvas')
          canvas.width = Math.round(picture.naturalWidth * scale)
          canvas.height = Math.round(picture.naturalHeight * scale)
          const context = canvas.getContext('2d')
          context.imageSmoothingQuality = 'high'
          context.drawImage(picture, 0, 0, canvas.width, canvas.height)
          const url = canvas.toDataURL('image/webp', quality)
          if (!url.startsWith('data:image/webp')) throw new Error('This browser cannot write WebP.')
          return url.slice(url.indexOf(',') + 1)
        },
        { data: original.toString('base64'), type, box: BOX, quality: QUALITY },
      )

    // A few downloads at a time; the encoding happens one by one in the page.
    const downloads = missing.map((item, i) => ({ ...item, data: i < 8 ? item.original() : null }))
    for (const [i, item] of downloads.entries()) {
      const next = downloads[i + 8]
      if (next) next.data = next.original()
      const webp = Buffer.from(await encode(await item.data, item.type), 'base64')
      item.data = null
      await writeFile(`${NEXT}/${item.file}`, webp)
      if ((i + 1) % 200 === 0) console.log(`${i + 1} of ${missing.length} pictures`)
    }
  } finally {
    await browser.close()
  }
}

let total = 0
for (const picture of pictures) total += (await stat(`${NEXT}/${picture.file}`)).size
if (total > MAX_TOTAL_BYTES) {
  await rm(NEXT, { recursive: true, force: true })
  throw new Error(`The pictures take ${(total / 1e6).toFixed(1)} MB: lower QUALITY or BOX.`)
}

// Everything is ready: swap the folders, then write the catalog.
await rm(OLD, { recursive: true, force: true })
if (await present(FINAL)) await rename(FINAL, OLD)
await rename(NEXT, FINAL)
await rm(OLD, { recursive: true, force: true })
// One exercise per line: a later change to the catalog reads as a diff of the exercises it touches.
await writeFile(`${CATALOG}.next`, `[\n${catalog.map((e) => JSON.stringify(e)).join(',\n')}\n]\n`)
await rename(`${CATALOG}.next`, CATALOG)
console.log(
  `Saved ${catalog.length} exercises to ${CATALOG} and their pictures ` +
    `(${(total / 1e6).toFixed(1)} MB, ${missing.length} encoded now) to ${FINAL}/`,
)
