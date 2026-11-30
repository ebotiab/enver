import { expect, test } from '@playwright/test'

import { mockApi, TODAY } from './api.ts'

function task(id: number, title: string, due_on: string | null) {
  return { id, title, notes: '', due_on, done: false, done_at: null }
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
  expect(requested).toContain('?start=2026-12-07&end=2026-12-13')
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
  expect(api.sent('POST /api/events')).toEqual([
    {
      title: 'Cena con Marta',
      starts_on: '2026-12-02',
      ends_on: null,
      start_time: '21:00',
      end_time: null,
      location: 'Casa',
      notes: '',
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
  expect(api.sent('POST /api/tasks')).toEqual([
    { title: 'Llamar al banco', notes: '', due_on: null, done: false },
  ])
  await expect(page.getByLabel('Nueva tarea')).toHaveValue('')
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

test('adds a habit', async ({ page }) => {
  const api = await mockApi(page, {
    'GET /api/habits': [{ id: 1, name: 'Leer', position: 0, done: false }],
  })
  await page.goto('/agenda?v=habitos')
  await page.getByRole('button', { name: 'Añadir un hábito' }).click()
  const sheet = page.getByRole('dialog', { name: 'Nuevo hábito' })
  await sheet.getByLabel('Hábito').fill('Estirar')
  await sheet.getByRole('button', { name: 'Añadir hábito' }).click()
  expect(api.sent('POST /api/habits')).toEqual([{ name: 'Estirar', position: 1 }])
})
