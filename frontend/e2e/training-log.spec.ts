import { expect, test, type Page } from '@playwright/test'

import { mockApi, TODAY } from './api.ts'

// TODAY is Monday 30 November 2026: the log runs from the week of 12 oct to this one.
const gym = {
  id: 1,
  name: 'Fuerza A',
  notes: '',
  weekdays: [1, 3, 5],
  target_minutes: 45,
  paused: false,
  pause_note: '',
  position: 0,
  exercises: [
    { name: 'Press banca', sets: 4, reps: '8-10', load: '40 kg', rest_seconds: 90, notes: '' },
  ],
}

const gymToday = {
  id: 10,
  routine_id: gym.id,
  day: TODAY,
  title: 'Fuerza A',
  status: 'done',
  minutes: 45,
  effort: 7,
  pain: null,
  notes: '',
  sets: [],
}

function workout(id: number, day: string, extra: Record<string, unknown> = {}) {
  return { ...gymToday, id, day, routine_id: null, title: 'Paseo', effort: null, ...extra }
}

async function noSideScroll(page: Page) {
  const sizes = await page.evaluate(() => {
    const root = document.documentElement
    const dialog = document.querySelector('dialog[open]')
    return {
      page: [root.scrollWidth, root.clientWidth],
      dialog: dialog ? [dialog.scrollWidth, dialog.clientWidth] : [0, 0],
    }
  })
  expect(sizes.page[0]).toBe(sizes.page[1])
  expect(sizes.dialog[0]).toBe(sizes.dialog[1])
}

test.describe('the log', () => {
  test('draws a bar for each of the last eight weeks with its sessions', async ({ page }) => {
    await mockApi(page, {
      'GET /api/routines': [gym],
      'GET /api/workouts': [
        workout(4, '2026-12-01'),
        workout(3, TODAY),
        workout(5, '2026-11-25', { status: 'skipped', minutes: null }),
        workout(2, '2026-11-24'),
        workout(1, '2026-10-14'),
      ],
    })
    await page.goto('/deporte?v=registro')
    const chart = page.getByRole('figure', { name: 'Sesiones por semana' })
    await expect(chart.getByRole('img')).toHaveCount(8)
    await expect(chart.getByRole('img', { name: 'Esta semana: 2 sesiones' })).toBeVisible()
    // A workout that was not done is not a session.
    await expect(chart.getByRole('img', { name: 'Semana del 23 nov: 1 sesión' })).toBeVisible()
    // A week without sessions keeps its place.
    await expect(chart.getByRole('img', { name: 'Semana del 19 oct: 0 sesiones' })).toBeVisible()
    await expect(chart.getByRole('img', { name: 'Semana del 12 oct: 1 sesión' })).toBeVisible()
    await expect(chart.locator('[data-current]')).toHaveCount(1)
  })

  test('lists the workouts by week as cards and opens one to edit it', async ({ page }) => {
    const api = await mockApi(page, {
      'GET /api/routines': [gym],
      'GET /api/workouts': [
        { ...gymToday, id: 21, day: '2026-11-27', minutes: 50, pain: 1 },
        workout(20, '2026-11-18'),
      ],
    })
    await page.goto('/deporte?v=registro')
    await expect(page.getByRole('heading', { name: '23 nov – 29 nov' })).toBeVisible()
    await expect(page.getByRole('heading', { name: '16 nov – 22 nov' })).toBeVisible()
    await expect(
      page.getByRole('button', { name: 'Paseo, mié 18 nov: duración 45 min' }),
    ).toBeVisible()

    await page
      .getByRole('button', {
        name: 'Fuerza A, vie 27 nov: duración 50 min, esfuerzo 7 de 10, dolor 1 de 10',
      })
      .click()
    const summary = page.getByRole('dialog', { name: 'Fuerza A' })
    await expect(summary.getByText('50 min')).toBeVisible()
    await summary.getByRole('button', { name: 'Editar' }).click()
    const form = page.getByRole('dialog', { name: 'Editar entreno' })
    await form.getByLabel('Minutos').fill('55')
    await form.getByRole('button', { name: 'Guardar' }).click()
    await expect(form).toBeHidden()
    expect(api.sent('PUT /api/workouts/21')).toMatchObject([{ day: '2026-11-27', minutes: 55 }])
  })

  test('shows the hours of a guided workout and keeps them when it is edited', async ({ page }) => {
    const timed = {
      ...gymToday,
      id: 22,
      minutes: 46,
      started_at: '2026-11-30T17:05:00Z',
      ended_at: '2026-11-30T17:51:00Z',
    }
    const api = await mockApi(page, { 'GET /api/routines': [gym], 'GET /api/workouts': [timed] })
    await page.goto('/deporte?v=registro')
    const entry = page.getByRole('button', {
      name: /^Fuerza A, lun 30 nov: duración 46 min, horario 18:05 – 18:51/,
    })
    await expect(entry).toBeVisible()
    await expect(entry.getByText('18:05 – 18:51')).toBeVisible()

    await entry.click()
    const summary = page.getByRole('dialog', { name: 'Fuerza A' })
    await expect(summary.getByText('18:05 – 18:51')).toBeVisible()
    await summary.getByRole('button', { name: 'Editar' }).click()
    const form = page.getByRole('dialog', { name: 'Editar entreno' })
    await expect(form.getByText('Horario: 18:05 – 18:51')).toBeVisible()
    await form.getByLabel('Esfuerzo').fill('6')
    await form.getByRole('button', { name: 'Guardar' }).click()
    await expect(form).toBeHidden()
    expect(api.sent('PUT /api/workouts/22')).toMatchObject([
      { effort: 6, minutes: 46, started_at: timed.started_at, ended_at: timed.ended_at },
    ])
  })

  test('opens a summary with the sets by exercise, the notes and the figures', async ({ page }) => {
    const sets = [
      { exercise: 'Press banca', reps: 10, load_kg: 40 },
      { exercise: 'Press banca', reps: 8, load_kg: 42.5 },
      { exercise: 'Plancha', reps: null, load_kg: null },
    ]
    const notes = `Buenas sensaciones. ${'Hombro estable y sin molestias en todo el entreno. '.repeat(6)}`
    await mockApi(page, {
      'GET /api/routines': [gym],
      'GET /api/workouts': [{ ...gymToday, minutes: 125, sets, notes }],
    })
    await page.goto('/deporte?v=registro')
    const card = page.getByRole('button', {
      name: 'Fuerza A, lun 30 nov: duración 2 h 5 min, esfuerzo 7 de 10, 3 series, 740 kg movidos',
    })
    await expect(card.getByText('2 h 5 min')).toBeVisible()
    await expect(card.getByText('3 series')).toBeVisible()
    await expect(card.getByText('740 kg')).toBeVisible()
    expect((await card.boundingBox())?.height).toBeGreaterThanOrEqual(48)

    await card.click()
    const summary = page.getByRole('dialog', { name: 'Fuerza A' })
    const exercises = summary.getByRole('list', { name: 'Series por ejercicio' })
    await expect(exercises.getByRole('listitem')).toHaveCount(2)
    const press = exercises.getByRole('listitem').filter({ hasText: 'Press banca' })
    await expect(press.getByText('10 × 40 kg')).toBeVisible()
    await expect(press.getByText('8 × 42,5 kg')).toBeVisible()
    await expect(exercises.getByRole('listitem').filter({ hasText: 'Plancha' })).toContainText(
      '1 serie',
    )
    await expect(summary.getByText('2 h 5 min')).toBeVisible()
    await expect(summary.getByText('740 kg')).toBeVisible()
    // The figure says the number over its word, not the word twice.
    await expect(summary.getByRole('definition').filter({ hasText: /^3$/ })).toBeVisible()
    await expect(summary.getByRole('term').filter({ hasText: 'Series' })).toBeVisible()
    // The note starts folded: «más» shows it whole.
    await summary.getByRole('button', { name: 'más' }).click()
    await expect(summary.getByRole('button', { name: 'menos' })).toBeVisible()
    const edit = summary.getByRole('button', { name: 'Editar' })
    expect((await edit.boundingBox())?.height).toBeGreaterThanOrEqual(44)
  })

  test('shows a workout that was not done as such, and its summary is never empty', async ({
    page,
  }) => {
    await mockApi(page, {
      'GET /api/routines': [gym],
      'GET /api/workouts': [workout(30, '2026-11-24', { status: 'skipped', minutes: null })],
    })
    await page.goto('/deporte?v=registro')
    const card = page.getByRole('button', { name: 'Paseo, mar 24 nov, no hecho' })
    await expect(card.getByText('No hecho')).toBeVisible()
    await card.click()
    const summary = page.getByRole('dialog', { name: 'Paseo' })
    await expect(summary.getByText('No hecho')).toBeVisible()
    await expect(summary.getByText('Martes, 24 de noviembre')).toBeVisible()
    await expect(summary.getByText('Sin series ni notas')).toBeVisible()
    await expect(summary.getByRole('button', { name: 'Editar' })).toBeVisible()
  })

  test('deletes a workout from its form', async ({ page }) => {
    const api = await mockApi(page, {
      'GET /api/routines': [gym],
      'GET /api/workouts': [workout(40, '2026-11-24')],
    })
    await page.goto('/deporte?v=registro')
    await page.getByRole('button', { name: /^Paseo, mar 24 nov/ }).click()
    await page
      .getByRole('dialog', { name: 'Paseo' })
      .getByRole('button', { name: 'Editar' })
      .click()
    const form = page.getByRole('dialog', { name: 'Editar entreno' })
    await form.getByRole('button', { name: 'Eliminar' }).click()
    await form.getByRole('button', { name: 'Sí, eliminar' }).click()
    await expect(form).toBeHidden()
    expect(api.sent('DELETE /api/workouts/40')).toHaveLength(1)
  })

  test('logs a workout that follows no routine', async ({ page }) => {
    const api = await mockApi(page)
    await page.goto('/deporte?v=registro')
    await expect(page.getByText('No hay entrenos en las últimas ocho semanas.')).toBeVisible()
    await page.getByRole('button', { name: 'Registrar entreno' }).click()
    const form = page.getByRole('dialog', { name: 'Registrar entreno' })
    await form.getByLabel('Qué has hecho').fill('Paseo')
    await form.getByLabel('Minutos').fill('40')
    await form.getByRole('button', { name: 'Registrar' }).click()
    await expect(form).toBeHidden()
    expect(api.sent('POST /api/workouts')).toEqual([
      {
        routine_id: null,
        day: TODAY,
        title: 'Paseo',
        status: 'done',
        minutes: 40,
        effort: null,
        pain: null,
        notes: '',
        sets: [],
        started_at: null,
        ended_at: null,
      },
    ])
  })

  test('shows the chart, the button and two cards on a small phone without scrolling', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 667 })
    await mockApi(page, {
      'GET /api/routines': [gym],
      'GET /api/workouts': [
        { ...gymToday, id: 3, pain: 2, sets: [{ exercise: 'Press banca', reps: 10, load_kg: 40 }] },
        workout(2, '2026-11-28'),
        workout(1, '2026-11-26'),
      ],
    })
    await page.goto('/deporte?v=registro')
    await expect(page.getByRole('figure', { name: 'Sesiones por semana' })).toBeInViewport({
      ratio: 1,
    })
    await expect(page.getByRole('button', { name: 'Registrar entreno' })).toBeInViewport({
      ratio: 1,
    })
    await expect(page.getByRole('button', { name: /^Fuerza A, lun 30 nov/ })).toBeInViewport({
      ratio: 1,
    })
    await expect(page.getByRole('button', { name: /^Paseo, sáb 28 nov/ })).toBeInViewport({
      ratio: 1,
    })
  })

  test('long names, many sets, big loads and a long note never widen the screen', async ({
    page,
  }) => {
    const title = 'Fuerza de cuerpo completo con circuito y cardio x'
    const longName = 'Remo con cuerda en polea para deltoides posterior'
    expect(title).toHaveLength(49)
    expect(longName).toHaveLength(49)
    const sets = Array.from({ length: 12 }, (_, exercise) =>
      Array.from({ length: 5 }, () => ({
        exercise: `${longName.slice(0, 46)} ${String(exercise + 1).padStart(2, '0')}`,
        reps: 12,
        load_kg: 22.5,
      })),
    ).flat()
    const busy = Array.from({ length: 14 }, (_, index) =>
      workout(100 + index, index % 2 ? TODAY : '2026-12-01', { title: `Sesión ${index + 1}` }),
    )
    await mockApi(page, {
      'GET /api/routines': [gym],
      'GET /api/workouts': [
        {
          ...gymToday,
          id: 1,
          title,
          minutes: 125,
          pain: 10,
          sets,
          notes: 'n'.repeat(150) + ' ' + 'o'.repeat(149),
          started_at: '2026-11-30T17:05:00Z',
          ended_at: '2026-11-30T19:10:00Z',
        },
        ...busy,
        workout(2, '2026-11-24', {
          title,
          sets: [{ exercise: longName, reps: 50, load_kg: 25 }],
        }),
      ],
    })
    for (const width of [375, 1280]) {
      await page.setViewportSize({ width, height: 800 })
      await page.goto('/deporte?v=registro')
      const chart = page.getByRole('figure', { name: 'Sesiones por semana' })
      await expect(chart.getByRole('img', { name: 'Esta semana: 15 sesiones' })).toBeVisible()
      await expect(
        page.getByRole('button', { name: new RegExp(`^${title}, mar 24 nov`) }),
      ).toContainText('1.250 kg')
      await noSideScroll(page)
      await page.getByRole('button', { name: new RegExp(`^${title}, lun 30 nov`) }).click()
      const summary = page.getByRole('dialog', { name: title })
      await expect(summary.getByRole('list', { name: 'Series por ejercicio' })).toBeVisible()
      await expect(
        summary.getByRole('list', { name: 'Series por ejercicio' }).getByRole('listitem'),
      ).toHaveCount(12)
      await noSideScroll(page)
      await summary.getByRole('button', { name: 'más' }).click()
      await noSideScroll(page)
    }
  })

  test('keeps the four figures of a strength workout on one line of a short card', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 667 })
    const sets = Array.from({ length: 11 }, (_, index) => ({
      exercise: `Ejercicio ${Math.floor(index / 4) + 1}`,
      reps: 10,
      load_kg: index < 7 ? 20 : 30,
    }))
    await mockApi(page, {
      'GET /api/routines': [gym],
      'GET /api/workouts': [{ ...gymToday, minutes: 42, effort: 7, sets }],
    })
    await page.goto('/deporte?v=registro')
    const card = page.getByRole('button', {
      name: 'Fuerza A, lun 30 nov: duración 42 min, esfuerzo 7 de 10, 11 series, 2.600 kg movidos',
    })
    const tops = await Promise.all(
      ['42 min', '7', '11 series', '2.600 kg'].map(async (text) => {
        const box = await card.getByText(text, { exact: true }).boundingBox()
        return Math.round(box?.y ?? -1)
      }),
    )
    expect(new Set(tops).size).toBe(1)
    expect((await card.boundingBox())?.height).toBeLessThanOrEqual(84)
  })

  test('draws a week with one session clearly taller than an empty one', async ({ page }) => {
    const busy = Array.from({ length: 14 }, (_, index) => workout(200 + index, TODAY))
    await mockApi(page, {
      'GET /api/routines': [gym],
      'GET /api/workouts': [...busy, workout(1, '2026-11-24')],
    })
    await page.goto('/deporte?v=registro')
    const chart = page.getByRole('figure', { name: 'Sesiones por semana' })
    const one = await chart.getByRole('img', { name: 'Semana del 23 nov: 1 sesión' }).boundingBox()
    const none = await chart
      .getByRole('img', { name: 'Semana del 16 nov: 0 sesiones' })
      .boundingBox()
    expect(one?.height).toBeGreaterThanOrEqual(8)
    expect(none?.height).toBeLessThan(one?.height ?? 0)
  })

  test('shows the first exercise and its sets without scrolling the summary', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 })
    const sets = [
      { exercise: 'Press de banca con mancuernas', reps: 10, load_kg: 20 },
      { exercise: 'Press de banca con mancuernas', reps: 9, load_kg: 20 },
      { exercise: 'Press de banca con mancuernas', reps: 8, load_kg: 20 },
      { exercise: 'Remo en polea baja', reps: 10, load_kg: 47.5 },
    ]
    await mockApi(page, {
      'GET /api/routines': [gym],
      'GET /api/workouts': [
        {
          ...gymToday,
          minutes: 42,
          pain: 2,
          sets,
          started_at: '2026-11-30T17:05:00Z',
          ended_at: '2026-11-30T17:47:00Z',
        },
      ],
    })
    await page.goto('/deporte?v=registro')
    await page.getByRole('button', { name: /^Fuerza A, lun 30 nov/ }).click()
    const summary = page.getByRole('dialog', { name: 'Fuerza A' })
    const first = summary
      .getByRole('list', { name: 'Series por ejercicio' })
      .getByRole('listitem')
      .first()
    // Six figures take at most two short rows, not three rows of big tiles.
    const figures = await summary.locator('dl').boundingBox()
    expect(figures?.height).toBeLessThanOrEqual(130)
    await expect(first).toBeInViewport({ ratio: 1 })
    await expect(first.getByText('8 × 20 kg')).toBeInViewport({ ratio: 1 })
  })

  test('keeps the day apart from the result in the form on a small phone', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 })
    await mockApi(page)
    await page.goto('/deporte?v=registro')
    await page.getByRole('button', { name: 'Registrar entreno' }).click()
    const form = page.getByRole('dialog', { name: 'Registrar entreno' })
    const day = await form.getByLabel('Día').boundingBox()
    const result = await form.getByLabel('Resultado').boundingBox()
    expect((day?.x ?? 0) + (day?.width ?? 0)).toBeLessThanOrEqual((result?.x ?? 0) - 8)
  })
})
