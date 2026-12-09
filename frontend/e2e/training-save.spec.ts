import { expect, test, type Page, type Route } from '@playwright/test'

import { mockApi, NOW } from './api.ts'

// Saving a guided workout over a poor connection (issue 106): every attempt carries the key made
// when the workout started, so that the server keeps one; a save with no answer gives up in time;
// a save the server refuses says so; and the summary opens at its top.

const press = { name: 'Press banca', sets: 2, reps: '8', load: '40 kg', rest_seconds: null }
const row = { name: 'Remo', sets: 1, reps: '12', load: '', rest_seconds: null }
const gym = {
  id: 1,
  name: 'Fuerza A',
  notes: '',
  weekdays: [1, 3, 5],
  target_minutes: 45,
  paused: false,
  pause_note: '',
  position: 0,
  exercises: [press, row].map((exercise) => ({ ...exercise, notes: '' })),
}

/** How long a save waits for an answer before it counts as failed (GuidedFinish.tsx). */
const SAVE_SECONDS = 20
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

async function doTheGym(page: Page) {
  await page.goto('/deporte?entreno=1')
  const screen = page.getByRole('dialog', { name: 'Entreno: Fuerza A' })
  await screen.getByRole('button', { name: 'Serie 2', exact: true }).click()
  await screen.getByRole('button', { name: 'Siguiente' }).click()
  await screen.getByRole('button', { name: 'Serie 1', exact: true }).click()
  await page.clock.setFixedTime(new Date(NOW.getTime() + 40 * 60_000))
  await screen.getByRole('button', { name: 'Terminar' }).click()
  return screen
}

/** Saves that wait until let go, one at a time, in the order they were sent. */
async function heldSaves(page: Page) {
  const held: Route[] = []
  await page.route('**/api/workouts', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback()
    held.push(route)
  })
  return {
    count: () => held.length,
    /** Lets the oldest save still held reach the server (a browser that gave up ignores it). */
    release: async () => {
      const route = held.shift()
      await route?.fallback().catch(() => undefined)
    },
  }
}

async function comeBack(page: Page) {
  await page.goto('/deporte?v=rutinas')
  await page.getByText('Fuerza A').click()
  await page.getByRole('button', { name: 'Seguir' }).click()
}

test('every save of one workout carries the same key, after a reload too', async ({ page }) => {
  await mockApi(page, { 'GET /api/routines': [gym] })
  let refuse = true
  const sent: { client_key: string }[] = []
  await page.route('**/api/workouts', (route) => {
    if (route.request().method() !== 'POST') return route.fallback()
    sent.push(route.request().postDataJSON() as { client_key: string })
    return refuse
      ? route.fulfill({ status: 503, json: { detail: 'Unavailable' } })
      : route.fallback()
  })
  const screen = await doTheGym(page)
  await screen.getByRole('button', { name: 'Guardar entreno' }).click()
  await expect(screen.getByRole('button', { name: 'Reintentar' })).toBeEnabled()
  await page.reload()
  refuse = false
  await screen.getByRole('button', { name: /Guardar entreno|Reintentar/ }).click()
  await expect(screen).toBeHidden()
  expect(sent).toHaveLength(2)
  expect(sent[0].client_key).toMatch(UUID)
  expect(sent[1].client_key).toBe(sent[0].client_key)
})

test('a save held on the way, then leaving and saving again, sends one key', async ({ page }) => {
  const api = await mockApi(page, { 'GET /api/routines': [gym] })
  const saves = await heldSaves(page)
  const screen = await doTheGym(page)
  await screen.getByRole('button', { name: 'Guardar entreno' }).click()
  await expect(screen.getByRole('button', { name: 'Guardando…' })).toBeDisabled()

  // The person gives up waiting, comes back and saves again; the first save is still on its way.
  await screen.getByRole('button', { name: 'Salir' }).click()
  await expect(screen).toBeHidden()
  await comeBack(page)
  await screen.getByRole('button', { name: /Guardar entreno|Reintentar/ }).click()
  await expect.poll(saves.count).toBe(2)
  await saves.release()
  await saves.release()
  await expect(screen).toBeHidden()
  await expect(page.getByText('Entreno guardado')).toHaveCount(1)

  const sent = api.sent('POST /api/workouts') as { client_key: string }[]
  expect(sent).toHaveLength(2)
  expect(sent[0].client_key).toMatch(UUID)
  expect(sent[1].client_key).toBe(sent[0].client_key)
})

test('a save with no answer gives up in time, and trying again sends the same key', async ({
  page,
}) => {
  const api = await mockApi(page, { 'GET /api/routines': [gym] })
  const saves = await heldSaves(page)
  await page.clock.install({ time: NOW })
  const screen = await doTheGym(page)
  await screen.getByRole('button', { name: 'Guardar entreno' }).click()
  await expect(screen.getByRole('button', { name: 'Guardando…' })).toBeDisabled()

  await page.clock.runFor((SAVE_SECONDS - 1) * 1000)
  await expect(screen.getByRole('button', { name: 'Guardando…' })).toBeDisabled()
  await page.clock.runFor(2000)
  await expect(screen.getByRole('alert')).toHaveText(
    'No se ha guardado. Sigue en este dispositivo.',
  )
  await expect(screen.getByRole('button', { name: 'Reintentar' })).toBeEnabled()
  await expect(screen.getByRole('button', { name: 'Volver al entreno' })).toBeEnabled()

  // The first one arrives late: the browser no longer waits for it, and nothing changes.
  await saves.release()
  await expect(screen.getByRole('button', { name: 'Reintentar' })).toBeEnabled()

  await page.unroute('**/api/workouts')
  await screen.getByRole('button', { name: 'Reintentar' }).click()
  await expect(screen).toBeHidden()
  const sent = api.sent('POST /api/workouts') as { client_key: string }[]
  expect(sent.map((body) => body.client_key)).toEqual([sent[0].client_key, sent[0].client_key])
})

test('a save the server refuses says so, without asking to try again', async ({ page }) => {
  await mockApi(page, { 'GET /api/routines': [gym] })
  let posts = 0
  await page.route('**/api/workouts', (route) => {
    if (route.request().method() !== 'POST') return route.fallback()
    posts += 1
    return route.fulfill({ status: 422, json: { detail: [{ msg: 'Field required' }] } })
  })
  const screen = await doTheGym(page)
  await screen.getByRole('button', { name: 'Guardar entreno' }).click()
  await expect(screen.getByRole('alert')).toHaveText(
    'No se puede guardar así. Revisa los detalles.',
  )
  await expect(screen.getByRole('button', { name: 'Reintentar' })).toHaveCount(0)
  await expect(screen.getByRole('button', { name: 'Guardar entreno' })).toBeEnabled()
  // The details open, to change what was refused.
  await expect(screen.getByLabel('Nota')).toBeVisible()
  expect(posts).toBe(1)
})

for (const size of [
  { width: 375, height: 667 },
  { width: 375, height: 553 },
]) {
  for (const [path, how] of [
    ['going back to the workout', 'back'],
    ['leaving and coming back', 'leave'],
  ] as const) {
    test(`the summary opens at its top after ${path}, at ${size.width}×${size.height}`, async ({
      page,
    }) => {
      await page.setViewportSize(size)
      await mockApi(page, { 'GET /api/routines': [gym] })
      const screen = await doTheGym(page)
      await screen.getByRole('button', { name: 'Añadir detalles' }).click()
      await screen
        .getByRole('group', { name: 'Esfuerzo' })
        .getByRole('radio', { name: '7' })
        .click()
      await screen.getByLabel('Nota').fill('Bien')
      if (how === 'back') {
        await screen.getByRole('button', { name: 'Volver al entreno' }).click()
        await screen.getByRole('button', { name: 'Terminar' }).click()
      } else {
        await screen.getByRole('button', { name: 'Salir' }).click()
        await comeBack(page)
      }
      const summary = screen.getByRole('region', { name: 'Resumen del entreno' })
      await expect(summary.getByRole('heading', { name: 'Entreno terminado' })).toBeInViewport()
      for (const figure of await summary.getByRole('definition').all()) {
        await expect(figure).toBeInViewport({ ratio: 1 })
      }
      // The details are still there, open, below.
      await expect(screen.getByLabel('Nota')).toHaveValue('Bien')
    })
  }
}

/**
 * The first save, held while the person leaves, comes back and adds a note, reaches the server
 * just after the second one looked for it: the second answers 200 with the copy without the note.
 */
async function lateFirstSave(page: Page, putStatus = 200) {
  const server = { puts: [] as unknown[] }
  let first: Route | null = null
  await page.route('**/api/workouts', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback()
    const body = route.request().postDataJSON() as Record<string, unknown>
    if (!first) {
      first = route
      return
    }
    // The first one gets there now: it is the copy kept, and this one gets it back as it is.
    const kept = { id: 70, ...(first.request().postDataJSON() as object) }
    await first.fulfill({ status: 201, json: kept }).catch(() => undefined)
    return route.fulfill({ status: 200, json: { ...kept, client_key: body.client_key } })
  })
  await page.route('**/api/workouts/70', (route) => {
    server.puts.push(route.request().postDataJSON())
    return putStatus === 200
      ? route.fulfill({ json: { id: 70, ...(route.request().postDataJSON() as object) } })
      : route.fulfill({ status: putStatus, json: { detail: 'Unavailable' } })
  })
  return server
}

async function saveAgainWithANote(page: Page) {
  const screen = await doTheGym(page)
  await screen.getByRole('button', { name: 'Guardar entreno' }).click()
  await expect(screen.getByRole('button', { name: 'Guardando…' })).toBeDisabled()
  await screen.getByRole('button', { name: 'Salir' }).click()
  await expect(screen).toBeHidden()
  await comeBack(page)
  await screen.getByRole('button', { name: 'Añadir detalles' }).click()
  await screen.getByLabel('Nota').fill('Hombro bien')
  await screen.getByRole('button', { name: /Guardar entreno|Reintentar/ }).click()
  return screen
}

test('what was added before saving again reaches the copy that got there first', async ({
  page,
}) => {
  await mockApi(page, { 'GET /api/routines': [gym] })
  const server = await lateFirstSave(page)
  const screen = await saveAgainWithANote(page)
  await expect(screen).toBeHidden()
  await expect(page.getByText('Entreno guardado')).toHaveCount(1)
  expect(server.puts).toMatchObject([{ notes: 'Hombro bien' }])
})

test('a failed change of the copy that got there first is a failed save', async ({ page }) => {
  await mockApi(page, { 'GET /api/routines': [gym] })
  const server = await lateFirstSave(page, 503)
  const screen = await saveAgainWithANote(page)
  await expect(screen.getByRole('alert')).toHaveText(
    'No se ha guardado. Sigue en este dispositivo.',
  )
  await expect(screen.getByRole('button', { name: 'Reintentar' })).toBeEnabled()
  expect(server.puts).toMatchObject([{ notes: 'Hombro bien' }])
  // The workout is still on the device, with the note.
  await page.reload()
  await expect(screen.getByLabel('Nota')).toHaveValue('Hombro bien')
})
