import { expect, test } from '@playwright/test'

import { emptyToday, mockApi, NOW, profile, TODAY } from './api.ts'
import { shot } from './shots.ts'

const event = {
  id: 1,
  title: 'Comida con el equipo',
  starts_on: TODAY,
  ends_on: null,
  start_time: '14:00:00',
  end_time: '15:30:00',
  location: 'La Bodeguita',
  notes: '',
}

function meal(id: number, slot: string, recipe_name: string) {
  return {
    id,
    day: TODAY,
    slot,
    recipe_id: id,
    recipe_name,
    title: '',
    servings: 1,
    note: '',
    prepared: false,
  }
}

const task = {
  id: 7,
  title: 'Pedir cita con el dentista',
  notes: '',
  due_on: '2026-11-28',
  done: false,
  done_at: null,
}

const gym = {
  id: 3,
  name: 'Tren superior',
  paused: false,
  pause_note: '',
  target_minutes: 45,
  exercise_count: 6,
  workout: null,
}

const full = {
  ...emptyToday,
  events: [event],
  meals: [
    meal(1, 'breakfast', 'Avena'),
    meal(2, 'lunch', 'Lentejas'),
    meal(3, 'dinner', 'Tortilla'),
  ],
  tasks: [task],
  open_task_count: 4,
  habits: [
    {
      id: 5,
      name: 'Leer 20 minutos',
      position: 0,
      weekdays: [1, 2, 3, 4, 5, 6, 7],
      archived: false,
      since: '2026-11-01',
      done: false,
      due: true,
      current_streak: 4,
      best_streak: 9,
    },
  ],
  routines: [
    { ...gym, id: 4, name: 'Pierna', paused: true, pause_note: 'En pausa por el fisio' },
    gym,
  ],
  weight: { day: '2026-11-23', weight_kg: 73.1, waist_cm: null, note: '' },
  spending: { month: '2026-11', spent_cents: 41250, budget_cents: 166500 },
}

test('the name leads home from any screen', async ({ page }) => {
  await mockApi(page)
  await page.goto('/ajustes')
  // The E is drawn, not typed: the link is still called by the whole word.
  await page.getByRole('link', { name: 'Enver', exact: true }).click()
  await expect(page).toHaveURL(/\/$/)
})

test(
  'draws the day as a line, in order, with now in its place',
  { tag: '@shot' },
  async ({ page }) => {
    await mockApi(page, { 'GET /api/today': full })
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'Buenos días, Ada' })).toBeVisible()
    await expect(page.getByText('Lunes, 30 de noviembre')).toBeVisible()
    // It is 10:00: breakfast is behind, the rest ahead.
    const line = page.getByRole('list').filter({ hasText: 'Lentejas' })
    await expect(line.getByRole('listitem')).toHaveText([
      /Desayuno\s*Avena/,
      /10:00\s*Ahora.*14:00\s*Comida con el equipo\s*La Bodeguita/s,
      /Comida\s*Lentejas/,
      /Cena\s*Tortilla/,
    ])
    await shot(page, 'today')
  },
)

test('logs a planned routine and leaves a paused one alone', async ({ page }) => {
  const api = await mockApi(page, { 'GET /api/today': full })
  await page.goto('/')
  await expect(page.getByText('En pausa', { exact: true })).toBeVisible()
  // What is to do comes first, before what is on hold.
  const training = page
    .locator('section')
    .filter({ has: page.getByRole('heading', { name: 'Entrenar' }) })
  await expect(training.locator('[data-routine]')).toHaveText([/Tren superior/, /Pierna/])
  // The reason it is on hold is folded: tapping the row shows it whole.
  // Named once, and the whole row is the button: at least 40 px high and as wide as the panel.
  const paused = training.getByRole('button', { name: 'Pierna, en pausa', exact: true })
  const box = await paused.boundingBox()
  const row = await training.locator('[data-routine]').filter({ hasText: 'Pierna' }).boundingBox()
  expect(box!.height).toBeGreaterThanOrEqual(40)
  expect(box!.height).toBeGreaterThanOrEqual(row!.height - 1)
  expect(box!.width).toBeGreaterThanOrEqual(row!.width - 1)
  await expect(page.getByText('En pausa por el fisio')).toHaveCount(0)
  await paused.click()
  await expect(paused).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByText('En pausa por el fisio')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Registrar' })).toHaveCount(1)
  await page.getByRole('button', { name: 'Registrar' }).click()
  const sheet = page.getByRole('dialog', { name: 'Registrar entreno' })
  await expect(sheet.getByLabel('Qué has hecho')).toHaveValue('Tren superior')
  await sheet.getByRole('button', { name: 'Registrar' }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('POST /api/workouts')).toEqual([
    {
      routine_id: 3,
      day: TODAY,
      title: 'Tren superior',
      status: 'done',
      minutes: 45,
      effort: null,
      pain: null,
      notes: '',
      sets: [],
      started_at: null,
      ended_at: null,
    },
  ])
})

test('starts the guided workout of a routine still to do', async ({ page }) => {
  await mockApi(page, {
    'GET /api/today': full,
    'GET /api/routines': [
      {
        id: 3,
        name: 'Tren superior',
        notes: '',
        weekdays: [1],
        target_minutes: 45,
        paused: false,
        pause_note: '',
        position: 0,
        exercises: [{ name: 'Remo', sets: 3, reps: '12', load: '', rest_seconds: 60, notes: '' }],
      },
    ],
  })
  await page.goto('/')
  const training = page
    .locator('section')
    .filter({ has: page.getByRole('heading', { name: 'Entrenar' }) })
  await expect(training.getByText('6 ejercicios')).toBeVisible()
  await expect(training.getByText('En pausa', { exact: true })).toBeVisible()
  // Only the routine still to do can be started; the paused one says so and nothing else.
  await expect(training.getByRole('button', { name: 'Empezar' })).toHaveCount(1)
  await training.getByRole('button', { name: 'Empezar' }).click()
  await expect(page).toHaveURL(/\/deporte\?entreno=3/)
  await expect(page.getByRole('dialog', { name: 'Entreno: Tren superior' })).toBeVisible()
})

test('ticks a task and a habit', async ({ page }) => {
  const api = await mockApi(page, { 'GET /api/today': full })
  await page.goto('/')
  await expect(page.getByText('Era para el 28 nov')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Y 3 más' })).toBeVisible()
  await page.getByRole('checkbox', { name: 'Pedir cita con el dentista' }).check()
  await expect(page.getByText('4 días seguidos')).toBeVisible()
  await page.getByRole('checkbox', { name: 'Leer 20 minutos' }).check()
  await expect.poll(() => api.sent('PUT /api/tasks/7/done')).toEqual([{ done: true }])
  expect(api.sent('PUT /api/tasks/7')).toEqual([])
  await expect.poll(() => api.sent(`PUT /api/habits/5/checks/${TODAY}`)).toHaveLength(1)
})

test('gives a glance at the month and the weight', async ({ page }) => {
  await mockApi(page, { 'GET /api/today': full })
  await page.goto('/')
  await expect(page.getByRole('link', { name: /Gastado este mes/ })).toContainText('413 €')
  await expect(page.getByRole('link', { name: /Gastado este mes/ })).toContainText('1.665 €')
  await expect(page.getByRole('link', { name: /Peso/ })).toContainText('73,1 kg')
})

test('says so on an empty day and offers the way to fill it', async ({ page }) => {
  await mockApi(page)
  await page.goto('/')
  await expect(page.getByText('Hoy no hay citas ni menú')).toBeVisible()
  await expect(page.getByText('Nada pendiente para hoy.')).toBeVisible()
})

test('adds a task from anywhere with the Añadir button', async ({ page }) => {
  const api = await mockApi(page)
  await page.goto('/')
  await page.getByRole('button', { name: 'Añadir' }).first().click()
  const sheet = page.getByRole('dialog', { name: 'Añadir' })
  await sheet.getByLabel('Tarea', { exact: true }).fill('Renovar el abono')
  await sheet.getByRole('button', { name: 'Añadir tarea' }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('POST /api/tasks')).toEqual([
    { title: 'Renovar el abono', notes: '', due_on: null, done: false, repeat: null },
  ])
})

test('adds an expense from the Añadir button, reading a decimal comma', async ({ page }) => {
  const api = await mockApi(page, {
    'GET /api/categories': [
      { id: 2, name: 'Alimentación', monthly_budget_cents: null, position: 1, archived: false },
    ],
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Añadir' }).first().click()
  const sheet = page.getByRole('dialog', { name: 'Añadir' })
  await sheet.getByRole('tab', { name: 'Gasto' }).click()
  await sheet.getByLabel('Importe').fill('12,5')
  await sheet.getByLabel('Concepto').fill('Frutería')
  await sheet.getByLabel('Categoría').selectOption('Alimentación')
  await sheet.getByRole('button', { name: 'Anotar' }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('POST /api/transactions')).toEqual([
    {
      day: TODAY,
      description: 'Frutería',
      amount_cents: 1250,
      kind: 'expense',
      category_id: 2,
      account: '',
      source: 'manual',
      split_count: null,
      paid_by_me: true,
      settled: false,
    },
  ])
})

test('reports the time zone once, when the profile has none', async ({ page }) => {
  const api = await mockApi(page, {
    'GET /api/profile': {
      email: 'ada@example.com',
      display_name: '',
      timezone: null,
      currency: 'EUR',
      height_cm: null,
      target_weight_kg: null,
    },
  })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Buenos días' })).toBeVisible()
  await expect.poll(() => api.sent('PUT /api/profile')).toHaveLength(1)
  expect(api.sent('PUT /api/profile')[0]).toMatchObject({ timezone: 'Europe/Madrid' })
})

test('shows the occurrence of a repeating event that falls today', async ({ page }) => {
  const physio = {
    ...event,
    id: 7,
    title: 'Fisio',
    start_time: '18:30:00',
    end_time: '19:15:00',
    location: 'Clínica Norte',
    repeat: 'weekly',
    repeat_until: null,
    occurs_on: TODAY,
  }
  await mockApi(page, { 'GET /api/today': { ...emptyToday, events: [physio] } })
  await page.goto('/')
  await expect(page.getByText('Fisio')).toBeVisible()
  await expect(page.getByText('18:30', { exact: false }).first()).toBeVisible()
})

test('places the meals at the hours of a working day when there are some', async ({ page }) => {
  const routine = { ...profile.day_routine, breakfast: '07:15:00', lunch: '15:00:00' }
  await mockApi(page, {
    'GET /api/today': full,
    'GET /api/profile': { ...profile, day_routine: routine },
  })
  await page.goto('/')
  const line = page.getByRole('list').filter({ hasText: 'Lentejas' })
  // Monday: lunch at 15:00 comes after the 14:00 appointment; dinner keeps its rough place.
  await expect(line.getByRole('listitem')).toHaveText([
    /07:15\s*Avena\s*Desayuno/,
    /10:00\s*Ahora.*14:00\s*Comida con el equipo\s*La Bodeguita/s,
    /15:00\s*Lentejas\s*Comida/,
    /Cena\s*Tortilla/,
  ])
})

test('keeps now before an appointment still going when a meal inside it is over', async ({
  page,
}) => {
  const routine = { ...profile.day_routine, breakfast: '07:15:00', lunch: '14:30:00' }
  await mockApi(page, {
    'GET /api/today': {
      ...full,
      events: [{ ...event, start_time: '14:00:00', end_time: '16:00:00' }],
      meals: [meal(1, 'breakfast', 'Avena'), meal(2, 'lunch', 'Lentejas')],
    },
    'GET /api/profile': { ...profile, day_routine: routine },
  })
  // 15:00: lunch at 14:30 is over, but the appointment it falls in goes on until 16:00.
  await page.clock.setFixedTime(new Date(NOW.getTime() + 5 * 3_600_000))
  await page.goto('/')
  const line = page.getByRole('list').filter({ hasText: 'Lentejas' })
  await expect(line.getByRole('listitem')).toHaveText([
    /07:15\s*Avena\s*Desayuno/,
    /15:00\s*Ahora.*14:00\s*Comida con el equipo\s*La Bodeguita/s,
    /14:30\s*Lentejas\s*Comida/,
  ])
})

test('puts the events of external calendars on the line and says which could not be read', async ({
  page,
}) => {
  const external = {
    ...event,
    id: null,
    title: 'Reunión de equipo',
    start_time: '12:00:00',
    end_time: '12:30:00',
    location: '',
    external: { calendar_id: 4, calendar_name: 'Trabajo', uid: 'standup@x/2026-11-30T12:00' },
  }
  await mockApi(page, {
    'GET /api/today': {
      ...emptyToday,
      events: [external, event],
      unavailable_calendars: [{ id: 5, name: 'Clases' }],
    },
  })
  await page.goto('/')
  const line = page.getByRole('list').filter({ hasText: 'Reunión de equipo' })
  await expect(line.getByRole('listitem')).toHaveText([
    /12:00\s*Reunión de equipo\s*De «Trabajo»/,
    /14:00\s*Comida con el equipo\s*La Bodeguita/,
  ])
  await expect(
    page.getByText('No se ha podido leer el calendario «Clases»: sus citas no aparecen.'),
  ).toBeVisible()
})
