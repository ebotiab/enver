import { expect, test } from '@playwright/test'

import { mockApi, profile } from './api.ts'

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
      assistant_notes: '',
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
      assistant_notes: 'Cocino para dos. Sin gluten.',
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
