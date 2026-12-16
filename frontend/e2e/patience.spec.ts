import { expect, test, type Page, type Route } from '@playwright/test'

import { emptyToday, mockApi, NOW, TODAY } from './api.ts'

// A request that never gets an answer (a phone back from the background can keep such a
// connection) must not leave a screen waiting for ever: past its limit it fails like one with no
// connection (src/api/patience.ts). The page's clock is driven by the test, so nothing waits.

const task = {
  id: 7,
  title: 'Renovar el abono',
  notes: '',
  due_on: TODAY,
  done: false,
  done_at: null,
  repeat: null,
}

/** An answer that never comes. */
const never = (_route: Route) => new Promise(() => {})

/** Long enough for a request, its retry and the wait between them to run out. */
const ALL_PATIENCE_MS = 60_000

async function withClock(page: Page) {
  await page.clock.install({ time: NOW })
}

/**
 * Lets the page's time run, a second at a time, with a moment of real time between: the
 * requests that do get an answer (answered at once by the test) arrive before their limit.
 */
async function pass(page: Page, ms: number) {
  for (let done = 0; done < ms; done += 1000) {
    await page.clock.runFor(1000)
    await page.waitForTimeout(50)
  }
}

const notice = (page: Page) => page.getByRole('status').filter({ hasText: 'Sin conexión' })

test('a screen whose data never comes offers to retry instead of loading for ever', async ({
  page,
}) => {
  await withClock(page)
  await mockApi(page, { 'GET /api/tasks': never })
  await page.goto('/agenda?v=tareas')
  await expect(page.getByText('Cargando')).toBeVisible()

  await pass(page, ALL_PATIENCE_MS)
  await expect(page.getByRole('button', { name: 'Reintentar' }).first()).toBeVisible()
  await expect(page.getByText('Cargando')).toBeHidden()
})

test('a screen keeps what it had when asking again gets no answer, and says so', async ({
  page,
}) => {
  await withClock(page)
  const api = await mockApi(page, { 'GET /api/today': { ...emptyToday, tasks: [task] } })
  await page.goto('/')
  await expect(page.getByRole('checkbox', { name: 'Renovar el abono' })).toBeVisible()

  // A while later the person goes to another screen and back, which asks again for the day.
  // (mockApi fixes the page's date: move it, so that what is on screen is old enough.)
  await page.clock.setFixedTime(NOW.getTime() + 20_000)
  api.answer('GET /api/today', never)
  await page.getByRole('link', { name: 'Agenda', exact: true }).click()
  await page.getByRole('link', { name: 'Hoy', exact: true }).click()
  await pass(page, ALL_PATIENCE_MS)
  await expect(notice(page)).toBeVisible()
  await expect(page.getByRole('checkbox', { name: 'Renovar el abono' })).toBeVisible()
  await expect(page.getByText('No se han podido cargar los datos')).toBeHidden()
})

test('a save that never gets an answer ends and says it was not saved', async ({ page }) => {
  await withClock(page)
  await mockApi(page, { 'POST /api/tasks': never })
  await page.goto('/agenda?v=tareas')
  await page.getByLabel('Nueva tarea').fill('Llamar al banco')
  await page.getByLabel('Nueva tarea').press('Enter')

  // A save is not retried: one limit, and the message (which goes away by itself) shows.
  await pass(page, 16_000)
  await expect(page.getByText('Sin conexión: no se ha guardado.')).toBeVisible()
})
