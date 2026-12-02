// "Dime qué apunto", in Añadir: a sentence for the assistant, its answer and what it wrote down.
// What the assistant understands and saves is the API's (pytest); here, what the visor sends and
// shows.
import { expect, test, type Page } from '@playwright/test'

import { mockApi, TODAY } from './api.ts'

const ENABLED = { 'GET /api/assistant': { enabled: true } }

function change(fields: Record<string, unknown>) {
  return {
    title: '',
    day: TODAY,
    time: null,
    amount_cents: null,
    slot: null,
    minutes: null,
    weight_kg: null,
    ...fields,
  }
}

async function openSheet(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: 'Añadir' }).first().click()
  return page.getByRole('dialog', { name: 'Añadir' })
}

test('sends a sentence and shows the answer and what was written down', async ({ page }) => {
  const api = await mockApi(page, {
    ...ENABLED,
    'POST /api/assistant': {
      reply: 'Apuntado: 12 € en la frutería y fisio mañana a las 18:30.',
      changes: [
        change({ kind: 'expense', title: 'Frutería', amount_cents: 1200 }),
        change({ kind: 'event', title: 'Fisio', day: '2026-12-01', time: '18:30:00' }),
      ],
      conversation: null,
    },
  })
  const sheet = await openSheet(page)
  const field = sheet.getByLabel('Dime qué apunto')
  await expect(sheet.getByRole('button', { name: 'Enviar' })).toBeDisabled()
  await field.fill('12 euros en la frutería y mañana a las 18:30 fisio')
  await sheet.getByRole('button', { name: 'Enviar' }).click()

  await expect(
    sheet.getByText('Apuntado: 12 € en la frutería y fisio mañana a las 18:30.'),
  ).toBeVisible()
  const written = sheet.getByRole('list', { name: 'Apuntado' }).getByRole('listitem')
  await expect(written).toHaveText(['GastoFrutería · 12,00 € · Hoy', 'CitaFisio · Mañana · 18:30'])
  expect(api.sent('POST /api/assistant')).toEqual([
    { text: '12 euros en la frutería y mañana a las 18:30 fisio', conversation: null },
  ])
  // The sheet stays open with the answer, the field ready for another sentence.
  await expect(field).toHaveValue('')
  await expect(sheet).toBeVisible()
})

test('what it wrote down shows on the screen behind', async ({ page }) => {
  const api = await mockApi(page, {
    ...ENABLED,
    'POST /api/assistant': {
      reply: 'Apuntada la tarea.',
      changes: [change({ kind: 'task', title: 'Renovar el abono' })],
      conversation: null,
    },
  })
  const sheet = await openSheet(page)
  const task = { id: 7, title: 'Renovar el abono', notes: '', due_on: TODAY, done: false }
  api.answer('GET /api/today', {
    date: TODAY,
    display_name: 'Ada',
    events: [],
    unavailable_calendars: [],
    tasks: [{ ...task, done_at: null, repeat: null }],
    open_task_count: 1,
    habits: [],
    meals: [],
    routines: [],
    other_workouts: [],
    weight: null,
    spending: { month: '2026-11', spent_cents: 0, budget_cents: null },
  })
  await sheet.getByLabel('Dime qué apunto').fill('Renovar el abono hoy')
  await sheet.getByLabel('Dime qué apunto').press('Enter')
  await expect(sheet.getByText('Apuntada la tarea.')).toBeVisible()
  await sheet.getByRole('button', { name: 'Cerrar' }).click()
  await expect(page.getByRole('main').getByText('Renovar el abono')).toBeVisible()
})

test('when it asks, the next sentence answers its question', async ({ page }) => {
  const api = await mockApi(page, {
    ...ENABLED,
    'POST /api/assistant': { reply: '¿Cuánto fue?', changes: [], conversation: 'c0ffee' },
  })
  const sheet = await openSheet(page)
  const field = sheet.getByLabel('Dime qué apunto')
  await field.fill('He comprado fruta')
  await sheet.getByRole('button', { name: 'Enviar' }).click()
  await expect(sheet.getByText('¿Cuánto fue?')).toBeVisible()
  await expect(sheet.getByRole('list', { name: 'Apuntado' })).toBeHidden()

  api.answer('POST /api/assistant', {
    reply: 'Apuntado: 12 € de fruta.',
    changes: [change({ kind: 'expense', title: 'Fruta', amount_cents: 1200 })],
    conversation: null,
  })
  await field.fill('12 euros')
  await sheet.getByRole('button', { name: 'Enviar' }).click()
  await expect(sheet.getByText('Apuntado: 12 € de fruta.')).toBeVisible()
  await expect(sheet.getByText('¿Cuánto fue?')).toBeHidden()
  // The answer went with the question's id; what comes next is a new sentence.
  await field.fill('Otra cosa')
  await sheet.getByRole('button', { name: 'Enviar' }).click()
  await expect
    .poll(() => api.sent('POST /api/assistant'))
    .toEqual([
      { text: 'He comprado fruta', conversation: null },
      { text: '12 euros', conversation: 'c0ffee' },
      { text: 'Otra cosa', conversation: null },
    ])
})

test('says so when its question is no longer waiting for an answer', async ({ page }) => {
  const api = await mockApi(page, {
    ...ENABLED,
    'POST /api/assistant': { reply: '¿Cuánto fue?', changes: [], conversation: 'c0ffee' },
  })
  const sheet = await openSheet(page)
  const field = sheet.getByLabel('Dime qué apunto')
  await field.fill('He comprado fruta')
  await sheet.getByRole('button', { name: 'Enviar' }).click()
  await expect(sheet.getByText('¿Cuánto fue?')).toBeVisible()

  await page.route('**/api/assistant', (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({ status: 409, json: { detail: 'No longer waiting.' } })
      : route.fallback(),
  )
  await field.fill('12 euros')
  await sheet.getByRole('button', { name: 'Enviar' }).click()
  await expect(
    sheet.getByText('Esa pregunta ya no espera respuesta. Dilo otra vez, entero.'),
  ).toBeVisible()
  await expect(sheet.getByText('¿Cuánto fue?')).toBeHidden()
  await expect(field).toHaveValue('12 euros') // Kept, to complete it without typing it again.
  await expect(page.getByText('No se ha podido guardar')).toBeHidden()
  await page.unroute('**/api/assistant')

  // Said again, it is a sentence of its own.
  await sheet.getByRole('button', { name: 'Enviar' }).click()
  await expect
    .poll(() => api.sent('POST /api/assistant').at(-1))
    .toEqual({
      text: '12 euros',
      conversation: null,
    })
})

test('without a connection it says that nothing was saved', async ({ page }) => {
  const api = await mockApi(page, ENABLED)
  const sheet = await openSheet(page)
  const field = sheet.getByLabel('Dime qué apunto')
  await field.fill('12 euros en la frutería')
  await api.offline(true)
  await sheet.getByRole('button', { name: 'Enviar' }).click()
  await expect(page.getByText('Sin conexión: no se ha guardado.')).toBeVisible()
  await expect(field).toHaveValue('12 euros en la frutería')
  expect(api.sent('POST /api/assistant')).toEqual([])
})

test('is not there when the installation has no assistant', async ({ page }) => {
  await mockApi(page, { 'GET /api/assistant': { enabled: false } })
  const sheet = await openSheet(page)
  await expect(sheet.getByRole('tab', { name: 'Tarea' })).toBeVisible()
  await expect(sheet.getByLabel('Dime qué apunto')).toBeHidden()
})
