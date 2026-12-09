import { expect, test, type Locator, type Page } from '@playwright/test'

import { mockApi } from './api.ts'
import { BENCH, catalog, plank, press, progress } from './guided.ts'

// The set to do, in sight above the bar at the bottom, on a new exercise reached with «Siguiente»
// during a rest (#154): the rest's ring makes the bar tall, and on a short phone the first set of
// the next exercise would otherwise be under it. Also while its picture and its last session
// arrive late and push it down.

const exercise = (name: string, sets: number, photo: boolean) => ({
  name,
  sets,
  reps: '8-10',
  load: '20 kg',
  rest_seconds: 60,
  notes: '',
  ...(photo ? { catalog_id: BENCH } : {}),
})

// Names of one and two lines, with and without a picture, with 2, 4 and 6 sets.
const long = 'Press inclinado con mancuernas y pausa abajo'
const routine = {
  id: 1,
  name: 'Fuerza A',
  notes: '',
  weekdays: [1, 3, 5],
  target_minutes: 45,
  paused: false,
  pause_note: '',
  position: 0,
  exercises: [
    press,
    exercise(long, 6, true),
    exercise('Remo', 2, false),
    exercise(long, 4, false),
    exercise('Sentadilla', 6, true),
    exercise('Curl', 4, true),
    { ...plank, rest_seconds: 0 },
  ],
}
const NAMES = routine.exercises.map((one) => one.name)

/** The catalog and the last sessions arrive 1.5 s late, as on a slow connection. */
async function openSlow(page: Page) {
  await mockApi(page, { 'GET /api/routines': [routine] })
  const late = (json: unknown) => async (route: Parameters<Parameters<Page['route']>[1]>[0]) => {
    await new Promise((done) => setTimeout(done, 1500))
    await route.fulfill({ json })
  }
  await page.route('**/api/exercises', late(catalog))
  await page.route(
    '**/api/routines/1/progress',
    late([...progress, ...NAMES.slice(2).map(() => ({ exercise: '', last: null, history: [] }))]),
  )
  await page.goto('/deporte?entreno=1')
  return page.getByRole('dialog', { name: /^Entreno: / })
}

/** The row of the set to do lies whole between the top of the screen and the bar. */
async function inSight(screen: Locator) {
  const row = await screen.locator('[data-next-set]').boundingBox()
  const bar = await screen.locator('footer').boundingBox()
  expect(row, 'the set to do').not.toBeNull()
  expect(row!.y).toBeGreaterThanOrEqual(0)
  expect(row!.y + row!.height).toBeLessThanOrEqual(bar!.y)
}

for (const [width, height] of [
  [375, 553],
  [375, 667],
  [390, 800],
]) {
  test(`«Siguiente» in a rest shows the first set above the bar (${width}×${height})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height })
    const screen = await openSlow(page)
    // Through every exercise: one set ticked starts the rest, then on to the next one.
    for (const name of NAMES.slice(1, -1)) {
      await screen.getByRole('button', { name: 'Marcar serie 1' }).click()
      await expect(screen.getByRole('timer', { name: /^Descanso/ })).toBeVisible()
      await screen.getByRole('button', { name: 'Siguiente' }).click()
      await expect(screen.getByRole('heading', { name, level: 2 })).toBeVisible()
      await expect(screen.getByRole('button', { name: 'Serie 1', exact: true })).toHaveAttribute(
        'aria-pressed',
        'false',
      )
      for (const wait of [150, 850, 2000]) {
        await page.waitForTimeout(wait)
        await inSight(screen)
      }
    }
  })
}

test('«Siguiente» in a rest with the catalog late, right after opening (375×553)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 553 })
  const screen = await openSlow(page)
  // Before anything arrived: the picture and the last session come after the move.
  await screen.getByRole('button', { name: 'Marcar serie 1' }).click()
  await screen.getByRole('button', { name: 'Siguiente' }).click()
  await expect(screen.getByRole('heading', { name: long })).toBeVisible()
  for (const wait of [150, 850, 2000]) {
    await page.waitForTimeout(wait)
    await inSight(screen)
  }
})

test('a reload after «Siguiente» in a rest still shows the first set above the bar (375×553)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 553 })
  let screen = await openSlow(page)
  await screen.getByRole('button', { name: 'Marcar serie 1' }).click()
  await screen.getByRole('button', { name: 'Siguiente' }).click()
  await expect(screen.getByRole('heading', { name: long })).toBeVisible()
  await page.reload()
  screen = page.getByRole('dialog', { name: /^Entreno: / })
  await expect(screen.getByRole('timer', { name: /^Descanso/ })).toBeVisible()
  for (const wait of [150, 850, 2000]) {
    await page.waitForTimeout(wait)
    await inSight(screen)
  }
})
