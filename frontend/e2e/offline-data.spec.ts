import { expect, test, type Page } from '@playwright/test'

import { emptyToday, mockApi, TODAY } from './api.ts'

// What the app does while it is open and the connection goes: it keeps showing what it has,
// says that there is no connection, and saves nothing. Opening it again without a connection
// needs the service worker: those tests are in offline.spec.ts.

const task = {
  id: 7,
  title: 'Renovar el abono',
  notes: '',
  due_on: TODAY,
  done: false,
  done_at: null,
  repeat: null,
}

const line = {
  key: 'lentejas|g',
  name: 'Lentejas',
  unit: 'g',
  needed: 180,
  in_pantry: null,
  to_buy: 180,
  covered: false,
  recipes: ['Lentejas con verduras'],
  checked: false,
  section_id: null,
}

const shopping = {
  week_start: TODAY,
  lines: [line],
  extras: [],
  sections: [],
  groups: [{ section_id: null, name: 'Sin sección', lines: [line], extras: [] }],
}

function open(page: Page) {
  return mockApi(page, {
    'GET /api/today': { ...emptyToday, tasks: [task], open_task_count: 1 },
    'GET /api/shopping/*': shopping,
  })
}

const notice = (page: Page) => page.getByRole('status').filter({ hasText: 'Sin conexión' })

test('says there is no connection, keeps what it has and says when it is back', async ({
  page,
}) => {
  const api = await open(page)
  await page.goto('/')
  await expect(page.getByRole('checkbox', { name: 'Renovar el abono' })).toBeVisible()
  await expect(notice(page)).toBeHidden()

  await api.offline(true)
  await expect(notice(page)).toHaveText(/Ves lo último guardado en este dispositivo/)
  // Asking again fails: what was on screen stays, instead of "No se han podido cargar los datos".
  await notice(page).getByRole('button', { name: 'Reintentar' }).click()
  await expect(page.getByRole('checkbox', { name: 'Renovar el abono' })).toBeVisible()
  await expect(page.getByText('No se han podido cargar los datos')).toBeHidden()

  await api.offline(false)
  await expect(notice(page)).toBeHidden()
})

test('notices a connection that is there in name only', async ({ page }) => {
  await open(page)
  await page.goto('/')
  await expect(page.getByRole('checkbox', { name: 'Renovar el abono' })).toBeVisible()
  // The phone says it is connected, but no request gets an answer (one bar of coverage).
  await page.route('**/api/events*', (route) => route.abort('internetdisconnected'))
  await page.getByRole('link', { name: 'Agenda' }).first().click()
  await expect(notice(page)).toBeVisible()

  // And an answer, whatever the phone says, means the connection is back.
  await page.unroute('**/api/events*')
  await notice(page).getByRole('button', { name: 'Reintentar' }).click()
  await expect(notice(page)).toBeHidden()
})

test('has the shopping list of the week although its tab was never opened', async ({ page }) => {
  const api = await open(page)
  await page.goto('/')
  await expect.poll(() => api.sent(`GET /api/shopping/${TODAY}`).length).toBe(1)

  await api.offline(true)
  await page.getByRole('link', { name: 'Comida' }).first().click()
  await page.getByRole('tab', { name: 'Compra' }).click()
  await expect(page.getByRole('checkbox', { name: 'Lentejas' })).toBeVisible()
})

test('a screen never seen says that it could not load', async ({ page }) => {
  const api = await open(page)
  await page.goto('/')
  await expect(page.getByRole('checkbox', { name: 'Renovar el abono' })).toBeVisible()
  await api.offline(true)
  await page.getByRole('link', { name: 'Dinero' }).first().click()
  await expect(page.getByText('No se han podido cargar los datos')).toBeVisible()
})

test('saving without a connection says that nothing was saved', async ({ page }) => {
  const api = await open(page)
  await page.goto('/agenda?v=tareas')
  await expect(page.getByLabel('Nueva tarea')).toBeVisible()
  await api.offline(true)
  await page.getByLabel('Nueva tarea').fill('Llevar el coche al taller')
  await page.getByLabel('Nueva tarea').press('Enter')
  await expect(page.getByText('Sin conexión: no se ha guardado.')).toBeVisible()

  // It was not kept to be sent later either: with the connection back, nothing arrives.
  await api.offline(false)
  await expect(notice(page)).toBeHidden()
  await expect.poll(() => api.sent('GET /api/tasks').length).toBeGreaterThan(1)
  expect(api.sent('POST /api/tasks')).toEqual([])
})

test('a session that ended shows the sign-in form, whatever request finds out', async ({
  page,
}) => {
  await open(page)
  await page.goto('/')
  await expect(page.getByRole('checkbox', { name: 'Renovar el abono' })).toBeVisible()
  await page.route('**/api/events*', (route) =>
    route.fulfill({ status: 401, json: { detail: 'Not signed in.' } }),
  )
  await page.getByRole('link', { name: 'Agenda' }).first().click()
  await expect(page.getByRole('form', { name: 'Iniciar sesión' })).toBeVisible()
})

test('does not sign out without a connection, and says so', async ({ page }) => {
  const api = await open(page)
  await page.goto('/ajustes')
  await expect(page.getByRole('button', { name: 'Cerrar sesión' })).toBeVisible()
  await api.offline(true)
  await page.getByRole('button', { name: 'Cerrar sesión' }).click()
  await expect(page.getByText('Sin conexión: no se puede cerrar la sesión ahora.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Cerrar sesión' })).toBeVisible()
})

test('stays signed in when the server refuses to sign out, and says so', async ({ page }) => {
  await open(page)
  await page.route('**/api/auth/logout', (route) => route.fulfill({ status: 503, json: {} }))
  await page.goto('/ajustes')
  await page.getByRole('button', { name: 'Cerrar sesión' }).click()
  await expect(
    page.getByText('No se ha podido cerrar la sesión. Inténtalo de nuevo.'),
  ).toBeVisible()
  await expect(page.getByRole('button', { name: 'Cerrar sesión' })).toBeVisible()
})
