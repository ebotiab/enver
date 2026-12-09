import { expect, test } from '@playwright/test'

import { mockApi, TODAY } from './api.ts'
import { shot } from './shots.ts'

function task(
  id: number,
  title: string,
  due_on: string | null,
  repeat: 'weekly' | 'monthly' | 'yearly' | null = null,
) {
  return { id, title, notes: '', due_on, done: false, done_at: null, repeat }
}

const trip = {
  id: 1,
  title: 'Escapada a la sierra',
  starts_on: '2026-12-05',
  ends_on: '2026-12-06',
  start_time: null,
  end_time: null,
  location: '',
  notes: '',
}

const physio = {
  id: 2,
  title: 'Fisio',
  starts_on: '2026-12-01',
  ends_on: null,
  start_time: '18:30:00',
  end_time: '19:15:00',
  location: 'Clínica Norte',
  notes: '',
}

test('shows the week with its events and the tasks due each day', async ({ page }) => {
  await mockApi(page, {
    'GET /api/events': [physio, trip],
    'GET /api/tasks': [task(3, 'Enviar la factura', '2026-12-01')],
  })
  await page.goto('/agenda')
  await expect(page.getByRole('heading', { name: 'Semana del 30 nov al 6 dic' })).toBeVisible()
  await expect(
    page.getByRole('button', { name: /Fisio.*18:30 a 19:15, Clínica Norte/ }),
  ).toBeVisible()
  // An event of several days shows on each of them.
  await expect(page.getByRole('button', { name: /Escapada a la sierra/ })).toHaveCount(2)
  await expect(page.getByRole('checkbox', { name: 'Enviar la factura' })).toBeVisible()
})

test('asks for another week and comes back', async ({ page }) => {
  const requested: string[] = []
  await mockApi(page, {
    'GET /api/events': (route: { request: () => { url: () => string } }) => {
      requested.push(new URL(route.request().url()).search)
      return []
    },
  })
  await page.goto('/agenda')
  await page.getByRole('button', { name: 'Semana siguiente' }).click()
  await expect(page.getByRole('heading', { name: 'Semana del 7 dic al 13 dic' })).toBeVisible()
  await expect.poll(() => requested).toContain('?start=2026-12-07&end=2026-12-13')
  await page.getByRole('button', { name: 'Esta semana' }).click()
  await expect(page.getByRole('heading', { name: 'Semana del 30 nov al 6 dic' })).toBeVisible()
})

test('adds an event to a day', async ({ page }) => {
  const api = await mockApi(page)
  await page.goto('/agenda')
  await page.getByRole('button', { name: 'Añadir a miércoles' }).click()
  const sheet = page.getByRole('dialog', { name: 'Nueva cita' })
  await sheet.getByLabel('Plan o cita').fill('Cena con Marta')
  await sheet.getByLabel('Empieza').fill('21:00')
  await sheet.getByLabel('Lugar').fill('Casa')
  await sheet.getByRole('button', { name: 'Añadir a la agenda' }).click()
  await expect
    .poll(() => api.sent('POST /api/events'))
    .toEqual([
      {
        title: 'Cena con Marta',
        starts_on: '2026-12-02',
        ends_on: null,
        start_time: '21:00',
        end_time: null,
        location: 'Casa',
        notes: '',
        repeat: null,
        repeat_until: null,
      },
    ])
})

test('groups the tasks by when they are due and adds one with Enter', async ({ page }) => {
  const api = await mockApi(page, {
    'GET /api/tasks': [
      task(1, 'Dentista', '2026-11-28'),
      task(2, 'Abono', TODAY),
      task(3, 'Regalo', '2026-12-04'),
      task(4, 'Ordenar fotos', null),
    ],
  })
  await page.goto('/agenda?v=tareas')
  for (const group of ['Atrasadas', 'Hoy', 'Próximas', 'Sin fecha']) {
    await expect(page.getByRole('heading', { name: group, exact: true })).toBeVisible()
  }
  await page.getByLabel('Nueva tarea').fill('Llamar al banco')
  await page.getByLabel('Nueva tarea').press('Enter')
  // The field empties once the API has answered: by then the request is recorded.
  await expect(page.getByLabel('Nueva tarea')).toHaveValue('')
  expect(api.sent('POST /api/tasks')).toEqual([
    { title: 'Llamar al banco', notes: '', due_on: null, done: false },
  ])
})

test('edits and deletes a task, asking before deleting', async ({ page }) => {
  const api = await mockApi(page, { 'GET /api/tasks': [task(2, 'Abono', TODAY)] })
  await page.goto('/agenda?v=tareas')
  await page.getByRole('button', { name: 'Abono' }).click()
  const sheet = page.getByRole('dialog', { name: 'Editar tarea' })
  await sheet.getByRole('button', { name: 'Eliminar' }).click()
  expect(api.sent('DELETE /api/tasks/2')).toHaveLength(0)
  await sheet.getByRole('button', { name: 'Sí, eliminar' }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('DELETE /api/tasks/2')).toHaveLength(1)
})

function habit(id: number, name: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    name,
    position: id - 1,
    weekdays: [1, 2, 3, 4, 5, 6, 7],
    archived: false,
    since: '2026-11-01',
    done: false,
    due: true,
    current_streak: 0,
    best_streak: 0,
    ...extra,
  }
}

/** Active habits for `/api/habits`, archived ones for `/api/habits?archived=true`. */
function habitLists(active: unknown[], archived: unknown[] = []) {
  return (route: { request: () => { url: () => string } }) =>
    new URL(route.request().url()).searchParams.get('archived') === 'true' ? archived : active
}

test('adds a habit due only on some weekdays', async ({ page }) => {
  const api = await mockApi(page, { 'GET /api/habits': habitLists([habit(1, 'Leer')]) })
  await page.goto('/agenda?v=habitos')
  await page.getByRole('button', { name: 'Añadir un hábito' }).click()
  const sheet = page.getByRole('dialog', { name: 'Nuevo hábito' })
  await sheet.getByLabel('Hábito').fill('Estirar')
  await sheet.getByRole('checkbox', { name: 'Sábado' }).uncheck()
  await sheet.getByRole('checkbox', { name: 'Domingo' }).uncheck()
  await sheet.getByRole('button', { name: 'Añadir hábito' }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('POST /api/habits')).toEqual([
    { name: 'Estirar', position: 1, weekdays: [1, 2, 3, 4, 5] },
  ])
})

test(
  'shows each habit with its streaks and which days of the last weeks it was done',
  { tag: '@shot' },
  async ({ page }) => {
    const requested: string[] = []
    await mockApi(page, {
      'GET /api/habits': habitLists([
        habit(1, 'Leer', { current_streak: 2, best_streak: 9 }),
        habit(2, 'Correr', { weekdays: [1, 3, 5] }),
      ]),
      'GET /api/habits/checks': (route: { request: () => { url: () => string } }) => {
        requested.push(new URL(route.request().url()).search)
        return [
          { habit_id: 1, day: '2026-11-28' },
          { habit_id: 1, day: '2026-11-29' },
          { habit_id: 2, day: '2026-11-27' },
        ]
      },
    })
    await page.goto('/agenda?v=habitos')
    await expect(page.getByText('Racha de 2 días · mejor 9 días')).toBeVisible()
    await expect(page.getByText('Sin racha todavía · L, X, V')).toBeVisible()
    // Twelve weeks, from the Monday eleven weeks before this one up to today.
    expect(requested).toContain('?start=2026-09-14&end=2026-11-30')

    const reading = page.getByRole('figure', { name: 'Últimas 12 semanas de Leer' })
    await expect(
      reading.getByRole('img', { name: 'Domingo, 29 de noviembre: hecho' }),
    ).toBeVisible()
    await expect(
      reading.getByRole('img', { name: 'Viernes, 27 de noviembre: sin hacer' }),
    ).toBeVisible()
    await expect(
      reading.getByRole('img', { name: 'Lunes, 30 de noviembre: pendiente' }),
    ).toBeVisible()
    const running = page.getByRole('figure', { name: 'Últimas 12 semanas de Correr' })
    await expect(
      running.getByRole('img', { name: 'Viernes, 27 de noviembre: hecho' }),
    ).toBeVisible()
    await expect(
      running.getByRole('img', { name: 'Sábado, 28 de noviembre: no toca' }),
    ).toBeVisible()
    // Nothing before the habit started, nothing after today.
    await expect(running.getByRole('img', { name: /31 de octubre/ })).toHaveCount(0)
    await expect(running.getByRole('img', { name: /1 de diciembre/ })).toHaveCount(0)
    await shot(page, 'agenda-habits')
  },
)

test('draws no history while it cannot be read, and offers to retry', async ({ page }) => {
  await mockApi(page, { 'GET /api/habits': habitLists([habit(1, 'Leer', { current_streak: 3 })]) })
  // Registered after mockApi, so it answers first.
  await page.route(
    (url) => url.pathname === '/api/habits/checks',
    (route) => route.fulfill({ status: 500, json: { detail: 'Fallo' } }),
  )
  await page.goto('/agenda?v=habitos')
  await expect(page.getByText('Racha de 3 días')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Reintentar' })).toBeVisible()
  await expect(page.getByRole('img', { name: /sin hacer/ })).toHaveCount(0)
})

test('puts a habit lower in the list', async ({ page }) => {
  const api = await mockApi(page, {
    'GET /api/habits': habitLists([habit(1, 'Leer'), habit(2, 'Correr'), habit(3, 'Estirar')]),
  })
  await page.goto('/agenda?v=habitos')
  await expect(page.getByRole('button', { name: 'Subir Leer' })).toBeDisabled()
  await page.getByRole('button', { name: 'Bajar Leer' }).click()
  await expect.poll(() => api.sent('PUT /api/habits/order')).toEqual([{ ids: [2, 1, 3] }])
})

test('archives a habit and brings an archived one back', async ({ page }) => {
  const api = await mockApi(page, {
    'GET /api/habits': habitLists(
      [habit(1, 'Leer', { weekdays: [6, 7] })],
      [habit(4, 'Meditar', { archived: true, best_streak: 5 })],
    ),
  })
  await page.goto('/agenda?v=habitos')
  await page.getByRole('button', { name: /^Leer/ }).click()
  const sheet = page.getByRole('dialog', { name: 'Editar hábito' })
  await expect(sheet.getByRole('checkbox', { name: 'Lunes' })).not.toBeChecked()
  await expect(sheet.getByRole('checkbox', { name: 'Sábado' })).toBeChecked()
  await sheet.getByRole('button', { name: 'Archivar' }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('PUT /api/habits/1')).toEqual([{ name: 'Leer', position: 0, archived: true }])

  await expect(page.getByRole('heading', { name: 'Archivados' })).toBeVisible()
  await expect(page.getByText('Sin racha · mejor 5 días')).toBeVisible()
  await page.getByRole('button', { name: 'Recuperar Meditar' }).click()
  await expect
    .poll(() => api.sent('PUT /api/habits/4'))
    .toEqual([{ name: 'Meditar', position: 1, archived: false }])
})

test('shows the month with its events marked and opens the week of a tapped day', async ({
  page,
}) => {
  const requested: string[] = []
  await mockApi(page, {
    'GET /api/events': (route: { request: () => { url: () => string } }) => {
      requested.push(new URL(route.request().url()).search)
      return [physio, trip]
    },
  })
  await page.goto('/agenda?v=mes')
  await expect(page.getByRole('heading', { name: 'Noviembre de 2026' })).toBeVisible()
  // November 2026 is drawn from Monday 26 October to Sunday 6 December.
  await expect.poll(() => requested).toContain('?start=2026-10-26&end=2026-12-06')
  await expect(page.getByRole('button', { name: 'Martes, 1 de diciembre: 1 cita' })).toBeVisible()
  // An event of several days marks each of them.
  await expect(page.getByRole('button', { name: 'Sábado, 5 de diciembre: 1 cita' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Domingo, 6 de diciembre: 1 cita' })).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Miércoles, 2 de diciembre', exact: true }),
  ).toBeVisible()

  await page.getByRole('button', { name: 'Sábado, 5 de diciembre: 1 cita' }).click()
  await expect(page).toHaveURL(/\/agenda\?dia=2026-12-05$/)
  await expect(page.getByRole('tab', { name: 'Semana' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByRole('heading', { name: 'Semana del 30 nov al 6 dic' })).toBeVisible()
  await expect(page.locator('[aria-current="true"]')).toContainText('5 dic')
})

test('moves to another month and keeps the chosen day after a reload', async ({ page }) => {
  const requested: string[] = []
  await mockApi(page, {
    'GET /api/events': (route: { request: () => { url: () => string } }) => {
      requested.push(new URL(route.request().url()).search)
      return []
    },
  })
  await page.goto('/agenda?v=mes')
  await page.getByRole('button', { name: 'Mes siguiente' }).click()
  await expect(page.getByRole('heading', { name: 'Diciembre de 2026' })).toBeVisible()
  await expect.poll(() => requested).toContain('?start=2026-11-30&end=2027-01-03')
  await page.getByRole('button', { name: 'Martes, 15 de diciembre', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Semana del 14 dic al 20 dic' })).toBeVisible()
  await expect.poll(() => requested).toContain('?start=2026-12-14&end=2026-12-20')

  await page.reload()
  await expect(page.getByRole('heading', { name: 'Semana del 14 dic al 20 dic' })).toBeVisible()
  await page.getByRole('tab', { name: 'Mes' }).click()
  await expect(page.getByRole('heading', { name: 'Diciembre de 2026' })).toBeVisible()
  await page.getByRole('button', { name: 'Este mes' }).click()
  await expect(page.getByRole('heading', { name: 'Noviembre de 2026' })).toBeVisible()
  await expect(page).toHaveURL(/\/agenda\?v=mes$/)
})

test('jumps to any date from the month', async ({ page }) => {
  await mockApi(page)
  await page.goto('/agenda?v=mes')
  await page.getByRole('button', { name: 'Ir a una fecha' }).click()
  const sheet = page.getByRole('dialog', { name: 'Ir a una fecha' })
  await sheet.getByLabel('Fecha').fill('2027-03-17')
  await sheet.getByRole('button', { name: 'Ir' }).click()
  await expect(sheet).toBeHidden()
  await expect(
    page.getByRole('heading', { name: 'Semana del 15 mar 2027 al 21 mar 2027' }),
  ).toBeVisible()
  await expect(page.locator('[aria-current="true"]')).toContainText('17 mar 2027')
})

test('makes a task repeat every month, warning about the 31st', async ({ page }) => {
  const api = await mockApi(page, { 'GET /api/tasks': [task(5, 'Pagar el alquiler', null)] })
  await page.goto('/agenda?v=tareas')
  await page.getByRole('button', { name: 'Pagar el alquiler' }).click()
  const sheet = page.getByRole('dialog', { name: 'Editar tarea' })
  await sheet.getByLabel('Se repite').selectOption('Cada mes')
  // A task that repeats needs its date: the form does not send without one.
  await sheet.getByRole('button', { name: 'Guardar' }).click()
  expect(api.sent('PUT /api/tasks/5')).toHaveLength(0)
  await sheet.getByLabel('Para el').fill('2027-01-31')
  await expect(sheet.getByText('Los meses sin día 31, cae en su último día.')).toBeVisible()
  await sheet.getByRole('button', { name: 'Guardar' }).click()
  await expect
    .poll(() => api.sent('PUT /api/tasks/5'))
    .toEqual([
      {
        title: 'Pagar el alquiler',
        notes: '',
        due_on: '2027-01-31',
        done: false,
        repeat: 'monthly',
      },
    ])
})

test('ticking a repeating task keeps its repetition and shows the next one', async ({ page }) => {
  const rent = task(5, 'Pagar el alquiler', TODAY, 'monthly')
  const api = await mockApi(page, { 'GET /api/tasks': [rent] })
  await page.goto('/agenda?v=tareas')
  await expect(page.getByTitle('Cada mes')).toBeVisible()
  // What the API answers once it is done: the next one, a month later.
  api.answer('GET /api/tasks', [{ ...task(6, 'Pagar el alquiler', '2026-12-30', 'monthly') }])
  await page.getByRole('checkbox', { name: 'Pagar el alquiler' }).click()
  // Only that it is done: a tick never sends the rest of the task, which may have changed.
  await expect.poll(() => api.sent('PUT /api/tasks/5/done')).toEqual([{ done: true }])
  expect(api.sent('PUT /api/tasks/5')).toEqual([])
  await expect(page.getByText('mié 30 dic')).toBeVisible()
})

test('stops repeating a task, saying the completed ones stay', async ({ page }) => {
  const api = await mockApi(page, {
    'GET /api/tasks': [task(5, 'Regar las plantas', TODAY, 'weekly')],
  })
  await page.goto('/agenda?v=tareas')
  await page.getByRole('button', { name: 'Regar las plantas' }).click()
  const sheet = page.getByRole('dialog', { name: 'Editar tarea' })
  await expect(sheet.getByLabel('Se repite')).toHaveValue('weekly')
  await sheet.getByLabel('Se repite').selectOption('No')
  await expect(sheet.getByText('Dejará de repetirse. Las ya completadas se quedan.')).toBeVisible()
  await sheet.getByRole('button', { name: 'Guardar' }).click()
  await expect
    .poll(() => api.sent('PUT /api/tasks/5'))
    .toEqual([{ title: 'Regar las plantas', notes: '', due_on: TODAY, done: false, repeat: null }])
})

// Repeating events --------------------------------------------------------------------------

/** One occurrence of a weekly series that started on 3 November. */
function weekly(occurs_on: string, changes: Record<string, unknown> = {}) {
  return {
    ...physio,
    id: 7,
    starts_on: occurs_on,
    repeat: 'weekly',
    repeat_until: null,
    occurs_on,
    ...changes,
  }
}

test('adds an event that repeats every week until a day', async ({ page }) => {
  const api = await mockApi(page)
  await page.goto('/agenda')
  await page.getByRole('button', { name: 'Añadir a miércoles' }).click()
  const sheet = page.getByRole('dialog', { name: 'Nueva cita' })
  await sheet.getByLabel('Plan o cita').fill('Inglés')
  await sheet.getByLabel('Empieza').fill('19:00')
  await sheet.getByLabel('Se repite').selectOption('Cada semana')
  await sheet.getByLabel('Hasta el').fill('2027-06-30')
  await sheet.getByRole('button', { name: 'Añadir a la agenda' }).click()
  await expect
    .poll(() => api.sent('POST /api/events'))
    .toEqual([
      {
        title: 'Inglés',
        starts_on: '2026-12-02',
        ends_on: null,
        start_time: '19:00',
        end_time: null,
        location: '',
        notes: '',
        repeat: 'weekly',
        repeat_until: '2027-06-30',
      },
    ])
})

test('shows every occurrence of a repeating event in the week and the month', async ({ page }) => {
  await mockApi(page, {
    'GET /api/events': [weekly('2026-12-01'), weekly('2026-11-24', { starts_on: '2026-12-03' })],
  })
  await page.goto('/agenda')
  await expect(page.getByRole('button', { name: /Fisio/ })).toHaveCount(2)
  await page.getByRole('tab', { name: 'Mes' }).click()
  await expect(page.getByRole('button', { name: 'Martes, 1 de diciembre: 1 cita' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Jueves, 3 de diciembre: 1 cita' })).toBeVisible()
})

test('moves only one day of a repeating event', async ({ page }) => {
  const api = await mockApi(page, { 'GET /api/events': [weekly('2026-12-01')] })
  await page.goto('/agenda')
  await page.getByRole('button', { name: /Fisio/ }).click()
  const sheet = page.getByRole('dialog', { name: 'Editar cita' })
  await expect(sheet.getByText('se repite cada semana')).toBeVisible()
  await expect(sheet.getByRole('radio', { name: 'Solo este día' })).toBeChecked()
  await sheet.getByLabel('Día', { exact: true }).fill('2026-12-02')
  await sheet.getByLabel('Empieza').fill('10:00')
  await sheet.getByRole('button', { name: 'Guardar este día' }).click()
  await expect
    .poll(() => api.sent('PUT /api/events/7/occurrences/2026-12-01'))
    .toEqual([{ starts_on: '2026-12-02', ends_on: null, start_time: '10:00', end_time: '19:15' }])
  expect(api.sent('PUT /api/events/7')).toHaveLength(0)
})

test('cancels only one day of a repeating event, asking first', async ({ page }) => {
  const api = await mockApi(page, {
    'GET /api/events': [weekly('2026-12-08', { starts_on: '2026-12-01' })],
  })
  await page.goto('/agenda')
  await page.getByRole('button', { name: /Fisio/ }).click()
  const sheet = page.getByRole('dialog', { name: 'Editar cita' })
  await sheet.getByRole('button', { name: 'Eliminar' }).click()
  await sheet.getByRole('button', { name: 'Sí, eliminar' }).click()
  // Named by the day it falls on in the series, even once moved.
  await expect.poll(() => api.sent('DELETE /api/events/7/occurrences/2026-12-08')).toHaveLength(1)
  expect(api.sent('DELETE /api/events/7')).toHaveLength(0)
})

test('edits the whole series from one of its days', async ({ page }) => {
  const series = { ...weekly('2026-11-03'), occurs_on: null }
  const api = await mockApi(page, {
    'GET /api/events': [weekly('2026-12-01')],
    'GET /api/events/7': series,
  })
  await page.goto('/agenda')
  await page.getByRole('button', { name: /Fisio/ }).click()
  const sheet = page.getByRole('dialog', { name: 'Editar cita' })
  await sheet.getByRole('radio', { name: 'Toda la serie' }).check()
  // The series' own first day, not the one tapped.
  await expect(sheet.getByLabel('Día', { exact: true })).toHaveValue('2026-11-03')
  await expect(sheet.getByLabel('Se repite')).toHaveValue('weekly')
  await sheet.getByLabel('Lugar').fill('Centro de salud')
  await sheet.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect
    .poll(() => api.sent('PUT /api/events/7'))
    .toEqual([
      {
        title: 'Fisio',
        starts_on: '2026-11-03',
        ends_on: null,
        start_time: '18:30',
        end_time: '19:15',
        location: 'Centro de salud',
        notes: '',
        repeat: 'weekly',
        repeat_until: null,
      },
    ])
})

// External calendars ------------------------------------------------------------------------

/** An event of an external calendar: no id, and where it comes from. */
const standUp = {
  ...physio,
  id: null,
  title: 'Reunión de equipo',
  start_time: '09:00:00',
  end_time: '09:30:00',
  location: '',
  repeat: null,
  repeat_until: null,
  occurs_on: null,
  external: { calendar_id: 4, calendar_name: 'Trabajo', uid: 'standup@x/2026-12-01T09:00' },
}

test('shows the events of an external calendar, read-only and with their calendar', async ({
  page,
}) => {
  await mockApi(page, { 'GET /api/events': [physio, standUp] })
  await page.goto('/agenda')
  const tuesday = page.getByRole('listitem').filter({ hasText: 'Reunión de equipo' })
  await expect(tuesday).toContainText('09:00 a 09:30')
  await expect(tuesday).toContainText('De «Trabajo»')
  // It cannot be opened to change it: only one's own event is a button.
  await expect(page.getByRole('button', { name: /Reunión de equipo/ })).toHaveCount(0)
  await page.getByRole('button', { name: /Fisio/ }).click()
  await expect(page.getByRole('dialog', { name: 'Editar cita' })).toBeVisible()
})

test('says which external calendar could not be read, in the week and the month', async ({
  page,
}) => {
  await mockApi(page, {
    'GET /api/events': [physio],
    'GET /api/calendars': [
      { id: 4, name: 'Trabajo', host: 'calendar.example', available: false },
      { id: 5, name: 'Clases', host: 'calendar.example', available: true },
    ],
  })
  await page.goto('/agenda')
  const notice = 'No se ha podido leer el calendario «Trabajo»: sus citas no aparecen.'
  await expect(page.getByText(notice)).toBeVisible()
  // One's own events are all there.
  await expect(page.getByRole('button', { name: /Fisio/ })).toBeVisible()
  await page.getByRole('tab', { name: 'Mes' }).click()
  await expect(page.getByText(notice)).toBeVisible()
})

test('says nothing when every external calendar can be read', async ({ page }) => {
  await mockApi(page, {
    'GET /api/events': [standUp],
    'GET /api/calendars': [{ id: 4, name: 'Trabajo', host: 'calendar.example', available: true }],
  })
  await page.goto('/agenda?v=mes')
  await expect(page.getByRole('button', { name: /1 de diciembre: 1 cita/ })).toBeVisible()
  await expect(page.getByText(/No se ha podido leer/)).toHaveCount(0)
})
