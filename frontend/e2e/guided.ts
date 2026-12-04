import { expect, type Locator, type Page } from '@playwright/test'

import { mockApi, NOW } from './api.ts'

// What the tests of the guided workout's clocks share: a routine with a set by reps and a set by
// time, the clock moved as a phone that slept would, and the device's beeps and apps recorded.

export const BENCH = 'Barbell_Bench_Press_-_Medium_Grip'
export const press = {
  name: 'Press banca',
  sets: 4,
  reps: '8-10',
  load: '40 kg',
  rest_seconds: 90,
  notes: '',
  catalog_id: BENCH,
}
export const plank = {
  name: 'Plancha',
  sets: 2,
  reps: '30 s',
  load: '',
  rest_seconds: 20,
  notes: '',
}
export const gym = {
  id: 1,
  name: 'Fuerza A',
  notes: '',
  weekdays: [1, 3, 5],
  target_minutes: 45,
  paused: false,
  pause_note: '',
  position: 0,
  exercises: [press, plank],
}
export const catalog = [
  {
    id: BENCH,
    name: 'Press de banca',
    name_en: 'Barbell Bench Press',
    primary_muscles: ['pecho'],
    secondary_muscles: [],
    equipment: 'barra',
    level: 'principiante',
    category: 'fuerza',
    images: [`/exercises/${BENCH}/0.webp`, `/exercises/${BENCH}/1.webp`],
    steps: ['Colócate.', 'Haz el movimiento y vuelve.'],
    common_rank: 1,
  },
]
export const progress = [
  {
    exercise: 'Press banca',
    last: { day: '2026-11-27', sets: [{ reps: 10, load_kg: 37.5 }] },
    history: [{ day: '2026-11-27', load_kg: 37.5 }],
  },
  { exercise: 'Plancha', last: null, history: [] },
]
export const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'

export const later = (seconds: number) => new Date(NOW.getTime() + seconds * 1000)

/** Moves the clock and tells the page it is back in view, as a phone that slept would. */
export async function wake(page: Page, at: Date) {
  await page.clock.setFixedTime(at)
  await page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
}

/** Counts the beeps and vibrations, and keeps the apps opened by address instead of opening them. */
export async function recordDevice(page: Page) {
  // A string, not a function: these files are checked without the browser's types.
  await page.addInitScript(`
    window.__device = { vibrations: [], tones: 0, opened: [] }
    navigator.vibrate = (pattern) => { window.__device.vibrations.push(pattern); return true }
    const Real = window.AudioContext
    window.AudioContext = class extends Real {
      createOscillator() {
        const tone = super.createOscillator()
        const start = tone.start.bind(tone)
        tone.start = (...args) => { window.__device.tones += 1; return start(...args) }
        return tone
      }
    }
    const click = HTMLAnchorElement.prototype.click
    HTMLAnchorElement.prototype.click = function () {
      if (this.href.startsWith('shortcuts:')) { window.__device.opened.push(this.href); return }
      return click.call(this)
    }
  `)
}
export const device = (page: Page) =>
  page.evaluate<{ vibrations: number[][]; tones: number; opened: string[] }>('window.__device')

export async function open(page: Page, routine: object = gym) {
  await mockApi(page, {
    'GET /api/routines': [routine],
    'GET /api/routines/1/progress': progress,
    'GET /api/exercises': catalog,
  })
  await page.goto('/deporte?entreno=1')
  return page.getByRole('dialog', { name: /^Entreno: / })
}

/** Whether a thing lies whole above the bar at the bottom, and below the top of the screen. */
export async function aboveBar(screen: Locator, thing: Locator) {
  const box = await thing.boundingBox()
  const bar = await screen.locator('footer').boundingBox()
  expect(box?.y ?? -1).toBeGreaterThanOrEqual(0)
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(bar?.y ?? 0)
}
