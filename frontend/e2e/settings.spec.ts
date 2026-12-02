import { expect, test, type Page, type Route } from '@playwright/test'

import { mockApi, noPortion, profile } from './api.ts'

test('saves the profile, reading decimal commas', async ({ page }) => {
  const api = await mockApi(page)
  await page.goto('/ajustes')
  await page.getByLabel('Cómo te llamas').fill('Ada L.')
  await page.getByLabel('Peso objetivo').fill('67,5')
  await page.getByRole('button', { name: 'Guardar perfil' }).click()
  await expect(page.getByText('Perfil guardado.')).toBeVisible()
  expect(api.sent('PUT /api/profile')).toEqual([
    {
      display_name: 'Ada L.',
      timezone: profile.timezone,
      currency: 'EUR',
      height_cm: 170,
      target_weight_kg: 67.5,
      birth_year: null,
      sex: null,
      activity_level: null,
      portion_factor: 1,
      assistant_notes: '',
      shared_expenses: false,
      day_routine: profile.day_routine,
    },
  ])
})

test('keeps notes for assistants in the profile', async ({ page }) => {
  const api = await mockApi(page, {
    'GET /api/profile': { ...profile, assistant_notes: 'Cocino para dos.' },
  })
  await page.goto('/ajustes')
  const notes = page.getByLabel('Notas para asistentes')
  await expect(notes).toHaveValue('Cocino para dos.')
  await expect(notes).toHaveAccessibleDescription(/antes de apuntar o planificar algo por ti/)
  await notes.fill('Cocino para dos. Sin gluten.')
  await page.getByRole('button', { name: 'Guardar perfil' }).click()
  await expect(page.getByText('Perfil guardado.')).toBeVisible()
  expect(api.sent('PUT /api/profile')).toEqual([
    {
      display_name: 'Ada',
      timezone: profile.timezone,
      currency: 'EUR',
      height_cm: 170,
      target_weight_kg: 68,
      birth_year: null,
      sex: null,
      activity_level: null,
      portion_factor: 1,
      assistant_notes: 'Cocino para dos. Sin gluten.',
      shared_expenses: false,
      day_routine: profile.day_routine,
    },
  ])
})

test('downloads a copy of the data', async ({ page }) => {
  await mockApi(page, { 'GET /api/export': { format: 'enver', version: 1, tasks: [] } })
  await page.goto('/ajustes')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Descargar una copia' }).click()
  expect((await download).suggestedFilename()).toBe('enver-2026-11-30.json')
})

test('loads a copy, emptying the account first when asked', async ({ page }) => {
  const api = await mockApi(page, { 'POST /api/import': { imported: { tasks: 1 } } })
  const requests: string[] = []
  page.on('request', (request) => {
    if (request.url().includes('/api/import')) requests.push(new URL(request.url()).search)
  })
  await page.goto('/ajustes')
  await page.getByLabel('Vaciar la cuenta antes de cargar').check()
  await page.getByLabel('Archivo de copia').setInputFiles({
    name: 'enver.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ tasks: [{ title: 'Importada' }] })),
  })
  await expect(page.getByText('Copia cargada.')).toBeVisible()
  expect(api.sent('POST /api/import')).toEqual([{ tasks: [{ title: 'Importada' }] }])
  expect(requests).toEqual(['?replace=true'])
})

test('refuses a file that is not a copy', async ({ page }) => {
  const api = await mockApi(page)
  await page.goto('/ajustes')
  await page.getByLabel('Archivo de copia').setInputFiles({
    name: 'notas.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('esto no es JSON'),
  })
  await expect(page.getByText('Ese archivo no es una copia de Enver.')).toBeVisible()
  expect(api.sent('POST /api/import')).toHaveLength(0)
})

test('says when automatic backups are off', async ({ page }) => {
  await mockApi(page)
  await page.goto('/ajustes')
  await expect(page.getByText('Esta instalación aún no hace copias automáticas')).toBeVisible()
  await expect(page.getByRole('button', { name: /Restaurar/ })).toHaveCount(0)
})

test('says when there is no automatic backup yet', async ({ page }) => {
  await mockApi(page, { 'GET /api/backups': { enabled: true, keep: 14, backups: [] } })
  await page.goto('/ajustes')
  await expect(page.getByText('Aún no hay ninguna copia automática.')).toBeVisible()
  await expect(page.getByText('Se conservan las 14 últimas.')).toBeVisible()
})

test('shows the last automatic backup and restores one after confirming', async ({ page }) => {
  const backups = [
    { id: 8, created_at: '2026-11-30T02:05:00Z', size_bytes: 2048 },
    { id: 7, created_at: '2026-11-29T02:04:00Z', size_bytes: 2000 },
  ]
  const api = await mockApi(page, {
    'GET /api/backups': { enabled: true, keep: 14, backups },
    'POST /api/backups/*/restore': { imported: { tasks: 3 } },
  })
  await page.goto('/ajustes')
  await expect(page.getByText('Última copia: 30 nov 2026, 3:05.')).toBeVisible()

  // Cancelling sends nothing.
  await page.getByRole('button', { name: 'Restaurar la copia del 29 nov 2026, 3:04' }).click()
  const dialog = page.getByRole('dialog', { name: 'Restaurar copia' })
  await expect(
    dialog.getByText('Tu cuenta volverá a estar como el 29 nov 2026, 3:04.'),
  ).toBeVisible()
  await dialog.getByRole('button', { name: 'Cancelar' }).click()
  await expect(dialog).toBeHidden()
  expect(api.sent('POST /api/backups/*/restore')).toHaveLength(0)

  await page.getByRole('button', { name: 'Restaurar la copia del 29 nov 2026, 3:04' }).click()
  await dialog.getByRole('button', { name: 'Sí, restaurar' }).click()
  await expect(page.getByText('Copia restaurada.')).toBeVisible()
  await expect(dialog).toBeHidden()
  expect(api.sent('POST /api/backups/7/restore')).toHaveLength(1)
  expect(api.sent('POST /api/backups/8/restore')).toHaveLength(0)
})

const note = {
  slug: 'como-trabajo',
  title: 'Cómo trabajo',
  updated_at: '2026-11-29T18:00:00Z',
}

test('lists the context notes and edits one, sending its exact text', async ({ page }) => {
  const api = await mockApi(page, {
    'GET /api/notes': [note],
    'GET /api/notes/como-trabajo': { ...note, body: '# Horario\n\nDe 8 a 15.' },
  })
  await page.goto('/ajustes')
  const list = page.getByRole('list', { name: 'Notas' })
  await expect(list.getByText('Cómo trabajo')).toBeVisible()
  await list.getByRole('button', { name: /Cómo trabajo/ }).click()

  const text = page.getByLabel('Texto')
  await expect(text).toHaveValue('# Horario\n\nDe 8 a 15.')
  await text.fill('# Horario\n\nDe 9 a 17.\n- Remoto los viernes.')
  await page.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  expect(api.sent('PUT /api/notes/como-trabajo')).toEqual([
    {
      slug: 'como-trabajo',
      title: 'Cómo trabajo',
      body: '# Horario\n\nDe 9 a 17.\n- Remoto los viernes.',
    },
  ])
})

test('creates a note whose identifier follows its title', async ({ page }) => {
  const api = await mockApi(page)
  await page.goto('/ajustes')
  await expect(page.getByText('Aún no hay notas')).toBeVisible()
  await page.getByRole('button', { name: 'Nueva nota' }).click()
  await page.getByLabel('Título').fill('Plan del año')
  await expect(page.getByLabel('Identificador')).toHaveValue('plan-del-ano')
  await page.getByLabel('Texto').fill('Correr una media maratón.')
  await page.getByRole('button', { name: 'Añadir nota' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  expect(api.sent('POST /api/notes')).toEqual([
    { slug: 'plan-del-ano', title: 'Plan del año', body: 'Correr una media maratón.' },
  ])
})

test('deletes a note after asking', async ({ page }) => {
  const api = await mockApi(page, {
    'GET /api/notes': [note],
    'GET /api/notes/como-trabajo': { ...note, body: '' },
  })
  await page.goto('/ajustes')
  await page.getByRole('button', { name: /Cómo trabajo/ }).click()
  await page.getByRole('button', { name: 'Eliminar' }).click()
  await page.getByRole('button', { name: 'Sí, eliminar' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  expect(api.sent('DELETE /api/notes/como-trabajo')).toHaveLength(1)
})

/** An API that keeps the profile it is sent, as the real one does. */
function savedProfile() {
  let current = { ...profile }
  return {
    'GET /api/profile': () => current,
    'PUT /api/profile': (route: Route) => {
      current = { ...current, ...(route.request().postDataJSON() as object) }
      return current
    },
  }
}

test('a profile saved right after the module keeps the module on', async ({ page }) => {
  const api = await mockApi(page, savedProfile())
  await page.goto('/ajustes')
  await page.getByRole('checkbox', { name: /Gastos compartidos del piso/ }).check()
  await page.getByLabel('Cómo te llamas').fill('Ada L.')
  await page.getByRole('button', { name: 'Guardar perfil' }).click()
  await expect.poll(() => api.sent('PUT /api/profile')).toHaveLength(2)
  expect(api.sent('PUT /api/profile')[1]).toMatchObject({
    display_name: 'Ada L.',
    shared_expenses: true,
  })
})

test('turns the shared-expenses module on, keeping the rest of the profile', async ({ page }) => {
  const api = await mockApi(page, savedProfile())
  await page.goto('/ajustes')
  const module = page.getByRole('checkbox', { name: /Gastos compartidos del piso/ })
  await expect(module).not.toBeChecked()
  await module.check()
  await expect.poll(() => api.sent('PUT /api/profile')).toHaveLength(1)
  const { email: _email, ...rest } = profile
  expect(api.sent('PUT /api/profile')).toEqual([{ ...rest, shared_expenses: true }])
})

test('saves the hours of a working day, leaving the blank ones unset', async ({ page }) => {
  const api = await mockApi(page)
  await page.goto('/ajustes')
  const section = page
    .locator('section')
    .filter({ has: page.getByRole('heading', { name: 'Un día laborable' }) })
  await section.getByLabel('Te levantas').fill('07:00')
  await section.getByLabel('Comida').fill('13:30')
  await section.getByLabel('Cena').fill('20:30')
  await section.getByRole('button', { name: 'Guardar rutina' }).click()
  const { email: _email, ...rest } = profile
  await expect
    .poll(() => api.sent('PUT /api/profile'))
    .toEqual([
      {
        ...rest,
        day_routine: {
          wake_up: '07:00',
          breakfast: null,
          lunch: '13:30',
          snack: null,
          dinner: '20:30',
          bed: null,
        },
      },
    ])
})

// External calendars ------------------------------------------------------------------------

const work = { id: 4, name: 'Trabajo', host: 'calendar.example', available: true }

test('adds an external calendar by its private address', async ({ page }) => {
  const api = await mockApi(page)
  await page.goto('/ajustes')
  await expect(page.getByText('Aún no hay calendarios')).toBeVisible()
  await page.getByRole('button', { name: 'Añadir calendario' }).click()
  await page.getByRole('dialog').getByLabel('Nombre').fill('Trabajo')
  await page
    .getByLabel(/^Dirección iCal privada/)
    .fill('webcal://calendar.example/private/basic.ics')
  await page.getByRole('dialog').getByRole('button', { name: 'Añadir calendario' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  expect(api.sent('POST /api/calendars')).toEqual([
    { name: 'Trabajo', url: 'webcal://calendar.example/private/basic.ics' },
  ])
})

test('lists the calendars with whether they can be read, never their address', async ({ page }) => {
  await mockApi(page, {
    'GET /api/calendars': [work, { ...work, id: 5, name: 'Clases', available: false }],
  })
  await page.goto('/ajustes')
  const list = page.getByRole('list', { name: 'Calendarios externos' })
  await expect(list.getByRole('listitem')).toHaveText([
    /Trabajo\s*calendar\.example · se lee bien/,
    /Clases\s*calendar\.example · no se ha podido leer/,
  ])
})

test('renames a calendar keeping its address unless a new one is given', async ({ page }) => {
  const api = await mockApi(page, { 'GET /api/calendars': [work] })
  await page.goto('/ajustes')
  await page.getByRole('button', { name: /Trabajo/ }).click()
  const address = page.getByLabel(/Nueva dirección iCal privada/)
  await expect(address).toHaveValue('')
  await page.getByRole('dialog').getByLabel('Nombre').fill('Oficina')
  await page.getByRole('dialog').getByRole('button', { name: 'Guardar' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()

  await page.getByRole('button', { name: /Trabajo/ }).click()
  await address.fill('https://calendar.example/new/basic.ics')
  await page.getByRole('dialog').getByRole('button', { name: 'Guardar' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  expect(api.sent('PUT /api/calendars/4')).toEqual([
    { name: 'Oficina', url: null },
    { name: 'Trabajo', url: 'https://calendar.example/new/basic.ics' },
  ])
})

test('deletes a calendar after asking', async ({ page }) => {
  const api = await mockApi(page, { 'GET /api/calendars': [work] })
  await page.goto('/ajustes')
  await page.getByRole('button', { name: /Trabajo/ }).click()
  await page.getByRole('button', { name: 'Eliminar' }).click()
  await page.getByRole('button', { name: 'Sí, eliminar' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  expect(api.sent('DELETE /api/calendars/4')).toHaveLength(1)
})

const portionSection = (page: Page) =>
  page.locator('section').filter({ has: page.getByRole('heading', { name: 'Tu ración' }) })

test('saves the data that sizes a serving, next to the height and the last weight', async ({
  page,
}) => {
  const api = await mockApi(page, {
    'GET /api/profile/portion': { ...noPortion, weight_kg: 70.5, weight_day: '2026-11-20' },
  })
  await page.goto('/ajustes')
  await expect(
    page.getByText('Último peso: 70,5 kg, el 20 nov. Se apunta en Entreno.'),
  ).toBeVisible()
  await page.getByLabel('Año de nacimiento').fill('1990')
  await page.getByLabel('Sexo').selectOption('Mujer')
  await page
    .getByLabel('Nivel de actividad')
    .selectOption('Moderada: deporte 3 a 5 días por semana')
  await page.getByRole('button', { name: 'Guardar perfil' }).click()
  await expect(page.getByText('Perfil guardado.')).toBeVisible()
  expect(api.sent('PUT /api/profile')).toEqual([
    expect.objectContaining({
      birth_year: 1990,
      sex: 'female',
      activity_level: 'moderate',
      portion_factor: 1,
    }),
  ])
})

test('says what is missing to suggest a serving', async ({ page }) => {
  await mockApi(page)
  await page.goto('/ajustes')
  const section = portionSection(page)
  await expect(section).toContainText(
    'Para sugerirte una ración falta un peso apuntado en Entreno, tu año de nacimiento, el sexo y tu nivel de actividad.',
  )
  await expect(section).toContainText('Es una orientación, no un consejo médico')
  await expect(section.getByRole('button', { name: /^Usar/ })).toHaveCount(0)
})

const suggestion = {
  ...noPortion,
  suggested: 1.3,
  missing: [],
  weight_kg: 70,
  weight_day: '2026-11-20',
  age: 30,
  resting_kcal: 1649,
  daily_kcal: 2556,
}

test('shows the suggested serving and how it is computed, saving it only when asked', async ({
  page,
}) => {
  const api = await mockApi(page, { 'GET /api/profile/portion': suggestion })
  await page.goto('/ajustes')
  const section = portionSection(page)
  await expect(section).toContainText('Según tu perfil: 1,3 raciones')
  await expect(section.getByLabel('Raciones por comida')).toHaveValue('1')
  await section.getByText('Cómo se calcula').click()
  await expect(section.getByRole('listitem')).toHaveText([
    /unas 1\.649 kcal al día.*Mifflin-St Jeor/,
    /unas 2\.556 kcal al día/,
    /2\.556 entre 2\.000, redondeado: 1,3\./,
  ])
  // Seeing the suggestion changes nothing.
  expect(api.sent('PUT /api/profile')).toEqual([])

  await section.getByRole('button', { name: 'Usar 1,3' }).click()
  await expect(page.getByText('Ración guardada.')).toBeVisible()
  expect(api.sent('PUT /api/profile')).toEqual([
    expect.objectContaining({ portion_factor: 1.3, display_name: 'Ada' }),
  ])
})

test('says when the serving is already the suggested one', async ({ page }) => {
  await mockApi(page, {
    'GET /api/profile': { ...profile, portion_factor: 1.3 },
    'GET /api/profile/portion': { ...suggestion, portion_factor: 1.3 },
  })
  await page.goto('/ajustes')
  const section = portionSection(page)
  await expect(section.getByLabel('Raciones por comida')).toHaveValue('1,3')
  await expect(section).toContainText('Es la que tienes.')
})

test('saves a serving by hand, refusing one out of range', async ({ page }) => {
  const api = await mockApi(page)
  await page.goto('/ajustes')
  const section = portionSection(page)
  await section.getByLabel('Raciones por comida').fill('5')
  await section.getByRole('button', { name: 'Guardar ración' }).click()
  await expect(section.getByRole('alert')).toContainText('entre 0,2 y 3')
  // A meal keeps one decimal of servings, so the factor too.
  await section.getByLabel('Raciones por comida').fill('1,15')
  await section.getByRole('button', { name: 'Guardar ración' }).click()
  await expect(section.getByRole('alert')).toContainText('con un decimal como mucho')
  expect(api.sent('PUT /api/profile')).toEqual([])

  await section.getByLabel('Raciones por comida').fill('1,1')
  await section.getByRole('button', { name: 'Guardar ración' }).click()
  await expect(page.getByText('Ración guardada.')).toBeVisible()
  expect(api.sent('PUT /api/profile')).toEqual([expect.objectContaining({ portion_factor: 1.1 })])
})

test('the profile under 18 gets no suggestion', async ({ page }) => {
  await mockApi(page, {
    'GET /api/profile/portion': { ...noPortion, missing: [], under_18: true },
  })
  await page.goto('/ajustes')
  await expect(portionSection(page)).toContainText('con menos de 18 años no se sugiere una ración')
})
