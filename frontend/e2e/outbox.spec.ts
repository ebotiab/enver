import { expect, test, type Page } from '@playwright/test'

import { emptyToday, mockApi, TODAY, user } from './api.ts'

// Ticks made without a connection: they show at once, wait, and are sent when it is back
// (src/offline/outbox.ts). That they survive closing the app is in offline.spec.ts.

const task = {
  id: 7,
  title: 'Renovar el abono',
  notes: '',
  due_on: TODAY,
  done: false,
  done_at: null,
  repeat: null,
}

const habit = {
  id: 5,
  name: 'Leer 20 minutos',
  position: 0,
  weekdays: [1, 2, 3, 4, 5, 6, 7],
  archived: false,
  since: '2026-11-01',
  done: false,
  due: true,
  current_streak: 0,
  best_streak: 3,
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

const extra = { id: 9, name: 'Pilas', checked: false, section_id: null }

const shopping = {
  week_start: TODAY,
  lines: [line],
  extras: [extra],
  sections: [],
  groups: [{ section_id: null, name: 'Sin sección', lines: [line], extras: [] }],
}

function open(page: Page) {
  return mockApi(page, {
    'GET /api/today': { ...emptyToday, tasks: [task], open_task_count: 1, habits: [habit] },
    'GET /api/shopping/*': shopping,
  })
}

const waiting = (page: Page) => page.getByRole('status').filter({ hasText: 'por enviar' })
const refused = (page: Page) => page.getByRole('alert').filter({ hasText: 'No se ha' })

async function compra(page: Page) {
  await page.getByRole('link', { name: 'Comida' }).first().click()
  await page.getByRole('tab', { name: 'Compra' }).click()
}

test('ticks a task, a habit and the shopping list without a connection, and sends them when it is back', async ({
  page,
}) => {
  const api = await open(page)
  await page.goto('/')
  await expect(page.getByRole('checkbox', { name: 'Renovar el abono' })).toBeVisible()
  await expect.poll(() => api.sent(`GET /api/shopping/${TODAY}`).length).toBe(1)
  await api.offline(true)

  await page.getByRole('checkbox', { name: 'Renovar el abono' }).check()
  await page.getByRole('checkbox', { name: 'Leer 20 minutos' }).check()
  await expect(waiting(page)).toContainText('2 cambios por enviar')
  await compra(page)
  await page.getByRole('checkbox', { name: 'Lentejas' }).check()
  await page.getByRole('checkbox', { name: 'Pilas' }).check()
  await expect(waiting(page)).toContainText('4 cambios por enviar')
  await expect(page.getByText('2 de 2 comprado')).toBeVisible()

  // They stay ticked long after a tick alone would have given up on the server.
  await page.waitForTimeout(6000)
  await expect(page.getByRole('checkbox', { name: 'Lentejas' })).toBeChecked()
  await page.getByRole('link', { name: 'Hoy' }).first().click()
  await expect(page.getByRole('checkbox', { name: 'Renovar el abono' })).toBeChecked()
  await expect(page.getByRole('checkbox', { name: 'Leer 20 minutos' })).toBeChecked()

  await api.offline(false)
  await expect(waiting(page)).toBeHidden()
  expect(api.sent('PUT /api/tasks/7/done')).toEqual([{ done: true }])
  expect(api.sent(`PUT /api/habits/5/checks/${TODAY}`)).toHaveLength(1)
  expect(api.sent(`PUT /api/shopping/${TODAY}/checks`)).toEqual([
    { key: 'lentejas|g', checked: true },
  ])
  expect(api.sent('PUT /api/shopping/extras/9')).toEqual([{ name: 'Pilas', checked: true }])
})

test('a tick undone before it left sends only how it ended', async ({ page }) => {
  const api = await open(page)
  await page.goto('/comida?v=compra')
  await expect(page.getByRole('checkbox', { name: 'Lentejas' })).toBeVisible()
  await api.offline(true)

  await page.getByRole('checkbox', { name: 'Lentejas' }).check()
  await page.getByRole('checkbox', { name: 'Lentejas' }).uncheck()
  await page.getByRole('checkbox', { name: 'Lentejas' }).check()
  await expect(waiting(page)).toContainText('1 cambio por enviar')

  await api.offline(false)
  await expect(waiting(page)).toBeHidden()
  expect(api.sent(`PUT /api/shopping/${TODAY}/checks`)).toEqual([
    { key: 'lentejas|g', checked: true },
  ])
})

test('a change the server refuses is told by its name until it is dismissed, and the rest are sent', async ({
  page,
}) => {
  const api = await open(page)
  await page.goto('/')
  await expect(page.getByRole('checkbox', { name: 'Renovar el abono' })).toBeVisible()
  await api.offline(true)
  await page.getByRole('checkbox', { name: 'Renovar el abono' }).check()
  await page.getByRole('checkbox', { name: 'Leer 20 minutos' }).check()
  await expect(waiting(page)).toContainText('2 cambios por enviar')

  // Meanwhile the task was deleted on another device.
  await page.route('**/api/tasks/7/done', (route) =>
    route.fulfill({ status: 404, json: { detail: 'Task not found.' } }),
  )
  await api.offline(false)

  await expect(refused(page)).toHaveText(/No se ha podido guardar: «Renovar el abono»/)
  await expect(waiting(page)).toBeHidden()
  expect(api.sent(`PUT /api/habits/5/checks/${TODAY}`)).toHaveLength(1)
  // It no longer shows as done: the server never took it.
  await expect(page.getByRole('checkbox', { name: 'Renovar el abono' })).not.toBeChecked()

  await refused(page).getByRole('button', { name: 'Entendido' }).click()
  await expect(refused(page)).toBeHidden()
})

test('a change the server fails to take waits and can be sent again', async ({ page }) => {
  const api = await open(page)
  await page.goto('/')
  await expect(page.getByRole('checkbox', { name: 'Leer 20 minutos' })).toBeVisible()
  await page.route('**/api/habits/5/checks/*', (route) => route.fulfill({ status: 503, json: {} }))
  await page.getByRole('checkbox', { name: 'Leer 20 minutos' }).check()
  await expect(waiting(page)).toContainText('1 cambio por enviar')
  await expect(page.getByRole('checkbox', { name: 'Leer 20 minutos' })).toBeChecked()

  await page.unroute('**/api/habits/5/checks/*')
  await waiting(page).getByRole('button', { name: 'Reintentar' }).click()
  await expect(waiting(page)).toBeHidden()
  expect(api.sent(`PUT /api/habits/5/checks/${TODAY}`)).toHaveLength(1)
})

test('with a connection a tick is sent at once', async ({ page }) => {
  const api = await open(page)
  await page.goto('/')
  await expect(page.getByRole('checkbox', { name: 'Leer 20 minutos' })).toBeVisible()
  // What the API answers once it is ticked.
  api.answer('GET /api/today', {
    ...emptyToday,
    tasks: [task],
    open_task_count: 1,
    habits: [{ ...habit, done: true }],
  })
  await page.getByRole('checkbox', { name: 'Leer 20 minutos' }).check()
  await expect.poll(() => api.sent(`PUT /api/habits/5/checks/${TODAY}`)).toHaveLength(1)
  await expect(waiting(page)).toBeHidden()
  await expect(page.getByRole('checkbox', { name: 'Leer 20 minutos' })).toBeChecked()
  // Unticking is the same thing said the other way.
  await page.getByRole('checkbox', { name: 'Leer 20 minutos' }).uncheck()
  await expect.poll(() => api.sent(`DELETE /api/habits/5/checks/${TODAY}`)).toHaveLength(1)
})

test('a line ticked without a connection offers nothing to the pantry', async ({ page }) => {
  const api = await open(page)
  await page.goto('/comida?v=compra')
  await expect(page.getByRole('checkbox', { name: 'Lentejas' })).toBeVisible()
  await api.offline(true)
  await page.getByRole('checkbox', { name: 'Lentejas' }).check()
  await expect(waiting(page)).toContainText('1 cambio por enviar')
  await expect(page.getByRole('dialog', { name: '¿Sumar a la despensa?' })).toBeHidden()

  // Nor when it is sent later: adding to the pantry cannot be repeated, so it is never queued.
  await api.offline(false)
  await expect(waiting(page)).toBeHidden()
  await expect(page.getByRole('dialog', { name: '¿Sumar a la despensa?' })).toBeHidden()
  expect(api.sent('POST /api/pantry/restock')).toEqual([])
})

test('a tick that finds the session ended waits for the person to sign in again', async ({
  page,
}) => {
  const api = await open(page)
  await page.goto('/')
  await expect(page.getByRole('checkbox', { name: 'Leer 20 minutos' })).toBeVisible()
  await api.offline(true)
  await page.getByRole('checkbox', { name: 'Leer 20 minutos' }).check()
  await expect(waiting(page)).toContainText('1 cambio por enviar')

  // The session ended while there was no connection.
  await page.route('**/api/habits/5/checks/*', (route) =>
    route.fulfill({ status: 401, json: { detail: 'Not signed in.' } }),
  )
  await api.offline(false)
  await expect(page.getByRole('form', { name: 'Iniciar sesión' })).toBeVisible()

  await page.unroute('**/api/habits/5/checks/*')
  api.answer('POST /api/auth/login', user)
  await page.getByLabel('Correo').fill(user.email)
  await page.getByLabel('Contraseña').fill('correct horse battery staple')
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('heading', { name: 'Buenos días, Ada' })).toBeVisible()
  await expect.poll(() => api.sent(`PUT /api/habits/5/checks/${TODAY}`)).toHaveLength(1)
})

test('a tick made by one account is never sent by another', async ({ page }) => {
  const api = await open(page)
  await page.goto('/')
  await expect(page.getByRole('checkbox', { name: 'Leer 20 minutos' })).toBeVisible()
  await api.offline(true)
  await page.getByRole('checkbox', { name: 'Leer 20 minutos' }).check()
  await expect(waiting(page)).toContainText('1 cambio por enviar')

  await page.route('**/api/habits/5/checks/*', (route) =>
    route.fulfill({ status: 401, json: { detail: 'Not signed in.' } }),
  )
  await api.offline(false)
  await expect(page.getByRole('form', { name: 'Iniciar sesión' })).toBeVisible()

  // Someone else signs in on this device.
  await page.unroute('**/api/habits/5/checks/*')
  const bob = { ...user, id: 2, email: 'bob@example.com' }
  api.answer('POST /api/auth/login', bob)
  api.answer('GET /api/today', { ...emptyToday, display_name: 'Bob' })
  await page.getByLabel('Correo').fill(bob.email)
  await page.getByLabel('Contraseña').fill('correct horse battery staple')
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('heading', { name: 'Buenos días, Bob' })).toBeVisible()
  await expect(waiting(page)).toBeHidden()
  expect(api.sent(`PUT /api/habits/5/checks/${TODAY}`)).toEqual([])
  // And nothing of it stays on the device, not even its name.
  expect(await page.evaluate("localStorage.getItem('enver:outbox')")).not.toContain('Leer')
})

test('a server that fails is not a refusal: everything waits, in order, and is sent later', async ({
  page,
}) => {
  const api = await open(page)
  await page.goto('/')
  await expect(page.getByRole('checkbox', { name: 'Renovar el abono' })).toBeVisible()
  await page.route('**/api/tasks/7/done', (route) => route.fulfill({ status: 503, json: {} }))
  await page.getByRole('checkbox', { name: 'Renovar el abono' }).check()
  await page.getByRole('checkbox', { name: 'Leer 20 minutos' }).check()
  await expect(waiting(page)).toContainText('2 cambios por enviar')

  // However many times it is tried while the server fails, nothing is given up on, and what
  // comes after the one that fails waits behind it.
  const retry = waiting(page).getByRole('button', { name: 'Reintentar' })
  for (let attempt = 0; attempt < 4; attempt++) {
    // Let this retry reach the failing server before changing its response for the next one.
    const response = page.waitForResponse('**/api/tasks/7/done')
    await retry.click()
    expect((await response).status()).toBe(503)
  }
  await expect(waiting(page)).toContainText('2 cambios por enviar')
  await expect(refused(page)).toBeHidden()
  await expect(page.getByRole('checkbox', { name: 'Renovar el abono' })).toBeChecked()
  expect(api.sent(`PUT /api/habits/5/checks/${TODAY}`)).toEqual([])

  await page.unroute('**/api/tasks/7/done')
  await retry.click()
  await expect(waiting(page)).toBeHidden()
  expect(api.sent('PUT /api/tasks/7/done')).toEqual([{ done: true }])
  expect(api.sent(`PUT /api/habits/5/checks/${TODAY}`)).toHaveLength(1)
})

test('sends what waits by itself when the connection is back without the phone saying so', async ({
  page,
}) => {
  test.setTimeout(60_000)
  const api = await open(page)
  await page.goto('/')
  await expect(page.getByRole('checkbox', { name: 'Leer 20 minutos' })).toBeVisible()
  // One bar of coverage: the phone says it is online and nothing gets an answer. No event of
  // the browser will say when that changes.
  await page.route('**/api/habits/5/checks/*', (route) => route.abort('internetdisconnected'))
  await page.getByRole('checkbox', { name: 'Leer 20 minutos' }).check()
  await expect(waiting(page)).toContainText('1 cambio por enviar')

  await page.unroute('**/api/habits/5/checks/*')
  await expect
    .poll(() => api.sent(`PUT /api/habits/5/checks/${TODAY}`).length, { timeout: 30_000 })
    .toBe(1)
  await expect(waiting(page)).toBeHidden()
})

test('does not sign out while ticks wait to be sent, and says so', async ({ page }) => {
  const api = await open(page)
  await page.goto('/')
  await expect(page.getByRole('checkbox', { name: 'Leer 20 minutos' })).toBeVisible()
  await api.offline(true)
  await page.getByRole('checkbox', { name: 'Leer 20 minutos' }).check()
  await expect(waiting(page)).toContainText('1 cambio por enviar')

  await page.getByRole('link', { name: 'Ajustes' }).first().click()
  await page.getByRole('button', { name: 'Cerrar sesión' }).click()
  await expect(
    page.getByText('Quedan cambios por enviar: no se puede cerrar la sesión todavía.'),
  ).toBeVisible()
  await expect(page.getByRole('button', { name: 'Cerrar sesión' })).toBeVisible()

  // With the connection back they are sent, and then signing out works.
  await api.offline(false)
  await expect(waiting(page)).toBeHidden()
  await page.getByRole('button', { name: 'Cerrar sesión' }).click()
  await expect(page.getByRole('form', { name: 'Iniciar sesión' })).toBeVisible()
  expect(api.sent(`PUT /api/habits/5/checks/${TODAY}`)).toHaveLength(1)
})
