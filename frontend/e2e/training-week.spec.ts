import { expect, test, type Page } from '@playwright/test'

import { mockApi, TODAY } from './api.ts'

// TODAY is Monday 30 November 2026: the week on screen runs from 30 nov to 6 dic.
const press = {
  name: 'Press banca',
  catalog_id: 'Barbell_Bench_Press_-_Medium_Grip',
  sets: 4,
  reps: '8-10',
  load: '40 kg',
  rest_seconds: 90,
  notes: '',
}
const row = { name: 'Remo', sets: 3, reps: '12', load: '', rest_seconds: null, notes: '' }

const gym = {
  id: 1,
  name: 'Fuerza A',
  notes: '',
  weekdays: [1, 3, 5],
  target_minutes: 45,
  paused: false,
  pause_note: '',
  position: 0,
  exercises: [press, row],
}
const knee = {
  id: 2,
  name: 'Rodilla',
  notes: '',
  weekdays: [1, 2, 3, 4, 5, 6, 7],
  target_minutes: 15,
  paused: false,
  pause_note: '',
  position: 1,
  exercises: [],
}
const run = {
  id: 3,
  name: 'Trote',
  notes: '',
  weekdays: [2],
  target_minutes: 30,
  paused: true,
  pause_note: 'Hasta que lo diga el fisio',
  position: 2,
  exercises: [],
}

function fromCatalog(id: string, name: string) {
  return {
    id,
    name,
    name_en: id.replaceAll('_', ' '),
    primary_muscles: ['pecho'],
    secondary_muscles: [],
    equipment: 'barra',
    level: 'principiante',
    category: 'fuerza',
    images: [`/exercises/${id}/0.webp`, `/exercises/${id}/1.webp`],
    steps: ['Colócate.', 'Haz el movimiento y vuelve.'],
    common_rank: null,
  }
}
const pictured = [
  'Barbell_Bench_Press_-_Medium_Grip',
  'Barbell_Squat',
  'Barbell_Curl',
  'Barbell_Deadlift',
  'Standing_Military_Press',
  'Dumbbell_Bench_Press',
  'Plank',
  'Svend_Press',
]
const catalog = pictured.map((id) => fromCatalog(id, id.replaceAll('_', ' ')))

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

const noJumps = {
  id: 40,
  title: 'Sin saltos',
  body: 'Bici sí, carrera no.',
  starts_on: '2026-11-20',
  ends_on: '2026-12-18',
  routine_ids: [knee.id],
  for_routines: true,
  state: 'current',
}
const water = {
  ...noJumps,
  id: 41,
  title: 'Beber agua',
  body: '',
  routine_ids: [],
  for_routines: false,
}
const shoulder = {
  ...noJumps,
  id: 42,
  title: 'Hombro con cuidado',
  starts_on: '2026-10-01',
  ends_on: '2026-10-31',
  routine_ids: [gym.id],
  state: 'past',
}

const days = (page: Page) => page.getByRole('list', { name: 'Días de la semana' })
const dayButton = (page: Page, name: string | RegExp) => days(page).getByRole('button', { name })

test.describe('the week', () => {
  test("shows today's routine as a card and starts the guided workout", async ({ page }) => {
    await mockApi(page, { 'GET /api/routines': [gym], 'GET /api/exercises': catalog })
    await page.goto('/deporte')
    const card = page.getByRole('region', { name: 'Hoy' })
    await expect(card.getByRole('heading', { name: 'Fuerza A' })).toBeVisible()
    await expect(card.getByText('2 ejercicios')).toBeVisible()
    await expect(card.getByText('45 min')).toBeVisible()
    // The picture of the linked exercise, and an icon for the one that has none.
    await expect(card.locator(`img[src^="/exercises/${press.catalog_id}/"]`)).toBeVisible()
    await card.getByRole('button', { name: 'Empezar' }).click()
    await expect(page.getByRole('dialog', { name: 'Entreno: Fuerza A' })).toBeVisible()
  })

  test('goes on with a guided workout left half done', async ({ page }) => {
    await mockApi(page, { 'GET /api/routines': [gym] })
    await page.goto('/deporte?entreno=1')
    const screen = page.getByRole('dialog', { name: 'Entreno: Fuerza A' })
    await screen.getByRole('button', { name: 'Marcar serie 1' }).click()
    await screen.getByRole('button', { name: 'Salir' }).click()
    await expect(screen).toBeHidden()
    await page.reload()
    await page.getByRole('region', { name: 'Hoy' }).getByRole('button', { name: 'Seguir' }).click()
    await expect(page.getByRole('dialog', { name: 'Entreno: Fuerza A' })).toBeVisible()
  })

  test('logs today by hand from the card', async ({ page }) => {
    const api = await mockApi(page, { 'GET /api/routines': [gym] })
    await page.goto('/deporte')
    await page
      .getByRole('region', { name: 'Hoy' })
      .getByRole('button', { name: 'Registrar' })
      .click()
    const form = page.getByRole('dialog', { name: 'Registrar entreno' })
    await expect(form.getByLabel('Qué has hecho')).toHaveValue('Fuerza A')
    await expect(form.getByLabel('Día')).toHaveValue(TODAY)
    await expect(form.getByLabel('Minutos')).toHaveValue('45')
    await form.getByLabel('Esfuerzo').fill('7')
    api.answer('GET /api/workouts', [gymToday])
    await form.getByRole('button', { name: 'Registrar' }).click()
    await expect(form).toBeHidden()
    expect(api.sent('POST /api/workouts')).toEqual([
      {
        routine_id: gym.id,
        day: TODAY,
        title: 'Fuerza A',
        status: 'done',
        minutes: 45,
        effort: 7,
        pain: null,
        notes: '',
        sets: [],
        started_at: null,
        ended_at: null,
      },
    ])
    // Done: no card left, a row that opens the workout, and the meter moves.
    const today = page.getByRole('region', { name: 'Hoy' })
    await expect(today.getByRole('button', { name: 'Empezar' })).toHaveCount(0)
    await expect(today.getByRole('button', { name: /Fuerza A, hecho/ })).toBeVisible()
    await expect(page.getByRole('meter', { name: 'Sesiones de la semana' })).toHaveAttribute(
      'aria-valuenow',
      '1',
    )
  })

  test('counts the sessions done and planned in a meter', async ({ page }) => {
    await mockApi(page, {
      'GET /api/routines': [gym, knee, run],
      'GET /api/workouts': [
        gymToday,
        { ...gymToday, id: 11, routine_id: null, title: 'Paseo', minutes: 30, effort: null },
      ],
    })
    await page.goto('/deporte')
    // Three gym days and seven knee days; the paused run is not asked for.
    const meter = page.getByRole('meter', { name: 'Sesiones de la semana' })
    await expect(meter).toHaveAttribute('aria-valuenow', '1')
    await expect(meter).toHaveAttribute('aria-valuemax', '10')
    await expect(meter).toHaveAttribute('aria-valuetext', '1 de 10 sesiones, 75 min')
    await expect(page.getByText('75 min')).toBeVisible()
  })

  test('marks each day by its state, not only by its colour', async ({ page }) => {
    await mockApi(page, {
      'GET /api/routines': [gym, knee, run],
      'GET /api/workouts': [gymToday],
    })
    // On Wednesday: Monday has a done and a missed session, Tuesday one on hold.
    await page.clock.setFixedTime(new Date('2026-12-02T10:00:00+01:00'))
    await page.goto('/deporte')
    await expect(
      dayButton(page, 'Lunes 30 nov: Fuerza A, hecho; Rodilla, sin registrar'),
    ).toBeVisible()
    await expect(
      dayButton(page, 'Martes 1 dic: Rodilla, sin registrar; Trote, en pausa'),
    ).toBeVisible()
    const wednesday = dayButton(
      page,
      'Miércoles 2 dic, hoy: Fuerza A, pendiente; Rodilla, pendiente',
    )
    await expect(wednesday).toHaveAttribute('aria-current', 'date')
    await expect(wednesday).toHaveAttribute('aria-pressed', 'true')
    await expect(dayButton(page, /^Jueves 3 dic: Rodilla, previsto$/)).toBeVisible()
    // The marks are drawn as different shapes.
    const monday = dayButton(page, /^Lunes/)
    await expect(monday.locator('[data-mark="done"]')).toHaveCount(1)
    await expect(monday.locator('[data-mark="missed"]')).toHaveCount(1)
    await expect(dayButton(page, /^Martes/).locator('[data-mark="paused"]')).toHaveCount(1)
    await expect(wednesday.locator('[data-mark="due"]')).toHaveCount(2)
    // Two routines today: two cards, each with its own buttons.
    const today = page.getByRole('region', { name: 'Hoy' })
    await expect(today.getByRole('heading', { name: 'Fuerza A' })).toBeVisible()
    await expect(today.getByRole('heading', { name: 'Rodilla' })).toBeVisible()
    await expect(today.getByRole('button', { name: 'Registrar' })).toHaveCount(2)
  })

  test('logs a past day late from the strip and comes back to this week', async ({ page }) => {
    await mockApi(page, { 'GET /api/routines': [gym, run] })
    await page.goto('/deporte')
    await expect(page.getByRole('button', { name: 'Esta semana' })).toBeHidden()
    await page.getByRole('button', { name: 'Semana anterior' }).click()
    await expect(page.getByRole('heading', { name: 'Semana del 23 nov al 29 nov' })).toBeVisible()
    // Three gym days last week, none logged: three days that say so.
    await expect(dayButton(page, /Fuerza A, sin registrar/)).toHaveCount(3)
    await dayButton(page, /^Miércoles 25 nov/).click()
    const day = page.getByRole('region', { name: 'Miércoles 25 nov' })
    await day.getByRole('button', { name: /Fuerza A, sin registrar/ }).click()
    const form = page.getByRole('dialog', { name: 'Registrar entreno' })
    await expect(form.getByLabel('Día')).toHaveValue('2026-11-25')
    await form.getByRole('button', { name: 'Cerrar' }).click()

    // A day on hold has nothing to log; a day with nothing planned is a day of rest.
    await dayButton(page, /^Martes 24 nov/).click()
    const tuesday = page.getByRole('region', { name: 'Martes 24 nov' })
    await expect(tuesday.getByText('En pausa', { exact: true })).toBeVisible()
    // Nothing to log on hold: its row only opens to show why it is paused.
    await expect(tuesday.getByText('Registrar')).toHaveCount(0)
    await tuesday.getByRole('button', { name: /Trote, en pausa/ }).click()
    await expect(tuesday.getByText('Hasta que lo diga el fisio')).toBeVisible()
    await dayButton(page, /^Jueves 26 nov/).click()
    await expect(page.getByRole('region', { name: 'Jueves 26 nov' })).toContainText('Descanso')

    await page.getByRole('button', { name: 'Esta semana' }).click()
    await expect(page.getByRole('heading', { name: 'Semana del 30 nov al 6 dic' })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Hoy' })).toBeVisible()
  })

  test('opens a logged workout to correct it', async ({ page }) => {
    await mockApi(page, { 'GET /api/routines': [gym], 'GET /api/workouts': [gymToday] })
    await page.goto('/deporte')
    await page
      .getByRole('region', { name: 'Hoy' })
      .getByRole('button', { name: /Fuerza A, hecho/ })
      .click()
    await expect(
      page.getByRole('dialog', { name: 'Editar entreno' }).getByLabel('Esfuerzo'),
    ).toHaveValue('7')
  })

  test('says what goes there on a week without routines', async ({ page }) => {
    await mockApi(page)
    await page.goto('/deporte')
    await expect(page.getByText('Todavía no tienes rutinas.')).toBeVisible()
    await page.getByRole('button', { name: 'Crear una rutina' }).click()
    await expect(page.getByRole('tab', { name: 'Rutinas' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
  })

  test('folds each guideline to its title and opens it when tapped', async ({ page }) => {
    await mockApi(page, {
      'GET /api/routines': [gym, knee],
      'GET /api/guidelines': [noJumps, water, shoulder],
    })
    await page.goto('/deporte')
    const pinned = page.getByRole('region', { name: 'Indicaciones de la semana' })
    await expect(pinned.getByRole('button', { name: 'Sin saltos' })).toBeVisible()
    await expect(pinned.getByRole('button', { name: 'Beber agua' })).toBeVisible()
    await expect(pinned).not.toContainText('Hombro con cuidado')
    await expect(pinned.getByText('Bici sí, carrera no.')).toHaveCount(0)
    await pinned.getByRole('button', { name: 'Sin saltos' }).click()
    await expect(pinned.getByRole('button', { name: 'Sin saltos' })).toHaveAttribute(
      'aria-expanded',
      'true',
    )
    await expect(pinned.getByText('Bici sí, carrera no.')).toBeVisible()
    await expect(pinned.getByText('Para Rodilla')).toBeVisible()
    await pinned.getByRole('button', { name: 'Beber agua' }).click()
    await expect(pinned.getByText('Para todo el entrenamiento')).toBeVisible()
  })

  test('keeps routines apart: logging one leaves the other pending', async ({ page }) => {
    const api = await mockApi(page, { 'GET /api/routines': [gym, knee] })
    await page.goto('/deporte')
    const gymCard = page.getByRole('article', { name: 'Fuerza A' })
    const kneeCard = page.getByRole('article', { name: 'Rodilla' })
    await gymCard.getByRole('button', { name: 'Registrar' }).click()
    const form = page.getByRole('dialog', { name: 'Registrar entreno' })
    const walk = {
      ...gymToday,
      id: 11,
      routine_id: null,
      title: 'Paseo',
      minutes: 30,
      effort: null,
    }
    api.answer('GET /api/workouts', [gymToday, walk])
    await form.getByRole('button', { name: 'Registrar' }).click()
    await expect(form).toBeHidden()

    // Only the gym session is logged: the knee card is still there to start or log.
    await expect(gymCard).toHaveCount(0)
    await expect(kneeCard.getByRole('button', { name: 'Registrar' })).toBeVisible()
    // Three gym days and seven knee days; the walk only adds its minutes.
    await expect(page.getByRole('meter', { name: 'Sesiones de la semana' })).toHaveAttribute(
      'aria-valuetext',
      '1 de 10 sesiones, 75 min',
    )
    const today = page.getByRole('region', { name: 'Hoy' })
    await expect(today.getByRole('button', { name: /Paseo, hecho/ })).toContainText('30 min')

    await expect(today.getByRole('button', { name: /Fuerza A, hecho/ })).toContainText('45 min')
    await today.getByRole('button', { name: /Fuerza A, hecho/ }).click()
    const edit = page.getByRole('dialog', { name: 'Editar entreno' })
    await expect(edit.getByLabel('Esfuerzo')).toHaveValue('7')
    await edit.getByLabel('Resultado').selectOption('Adaptado')
    await edit.getByRole('button', { name: 'Guardar' }).click()
    await expect(edit).toBeHidden()
    expect(api.sent('PUT /api/workouts/10')).toEqual([
      {
        routine_id: gym.id,
        day: TODAY,
        title: 'Fuerza A',
        status: 'adapted',
        minutes: 45,
        effort: 7,
        pain: null,
        notes: '',
        sets: [],
        started_at: null,
        ended_at: null,
      },
    ])
  })

  test('folds a paused routine to its name and shows why when tapped', async ({ page }) => {
    const quiet = { ...run, id: 4, name: 'Natación', pause_note: '' }
    await mockApi(page, {
      'GET /api/routines': [gym, { ...run, weekdays: [1] }, { ...quiet, weekdays: [1] }],
    })
    await page.goto('/deporte')
    const today = page.getByRole('region', { name: 'Hoy' })
    // Nothing to log on hold today: only the gym session can be logged.
    await expect(today.getByRole('button', { name: 'Registrar' })).toHaveCount(1)
    const paused = today.getByRole('button', { name: 'Trote, en pausa', exact: true })
    await expect(paused).toHaveAttribute('aria-expanded', 'false')
    await expect(today.getByText('Hasta que lo diga el fisio')).toHaveCount(0)
    await paused.click()
    await expect(paused).toHaveAttribute('aria-expanded', 'true')
    await expect(today.getByText('Hasta que lo diga el fisio')).toBeVisible()
    // On hold without a reason: nothing to open.
    await expect(today.getByText('Natación', { exact: true })).toBeVisible()
    await expect(today.getByRole('button', { name: /Natación/ })).toHaveCount(0)
  })

  test('draws a session not logged in the colour of the area, unlike one to come', async ({
    page,
  }) => {
    await mockApi(page, { 'GET /api/routines': [knee], 'GET /api/workouts': [] })
    await page.clock.setFixedTime(new Date('2026-12-02T10:00:00+01:00'))
    await page.goto('/deporte')
    const colour = (mark: string) =>
      days(page)
        .locator(`[data-mark="${mark}"]`)
        .first()
        .evaluate((element) => getComputedStyle(element).color)
    const accentColour = await days(page)
      .locator('[data-mark="due"]')
      .first()
      .evaluate((element) => getComputedStyle(element).borderTopColor)
    expect(await colour('missed')).toBe(accentColour)
    expect(await colour('upcoming')).not.toBe(accentColour)
  })
})

test.describe('a busy day', () => {
  test.use({ viewport: { width: 375, height: 667 } })
  const daily = (id: number) => ({ ...knee, id, name: `Rutina ${id}`, position: id })

  for (const count of [3, 4]) {
    test(`keeps the marks of ${count} routines inside their day`, async ({ page }) => {
      const routines = [1, 2, 3, 4].slice(0, count).map(daily)
      // On Monday the first ones were done and only the last one was not logged.
      const logged = routines.slice(0, -1).map((routine, place) => ({
        ...gymToday,
        id: 20 + place,
        routine_id: routine.id,
        title: routine.name,
      }))
      await mockApi(page, { 'GET /api/routines': routines, 'GET /api/workouts': logged })
      await page.clock.setFixedTime(new Date('2026-12-02T10:00:00+01:00'))
      await page.goto('/deporte')
      await expect(dayButton(page, /^Lunes/)).toBeVisible()
      expect(await days(page).getByRole('button').count()).toBe(7)
      for (const day of await days(page).getByRole('button').all()) {
        const cell = await day.boundingBox()
        for (const mark of await day.locator('[data-mark]').all()) {
          const box = await mark.boundingBox()
          expect(box!.x).toBeGreaterThanOrEqual(cell!.x)
          expect(box!.x + box!.width).toBeLessThanOrEqual(cell!.x + cell!.width)
        }
        // The count of the rest too: inside the cell, never over the next day.
        const row = await day.locator('[data-mark]').first().locator('..').boundingBox()
        expect(row!.x).toBeGreaterThanOrEqual(cell!.x)
        expect(row!.x + row!.width).toBeLessThanOrEqual(cell!.x + cell!.width)
      }
      // What asks for something is never the one left out: a past day shows "sin registrar".
      await expect(
        dayButton(page, /^Lunes/)
          .locator('[data-mark="missed"]')
          .first(),
      ).toBeVisible()
    })
  }
})

test.describe('the pictures of the card', () => {
  test('shows the neutral icon for a picture that fails and a link the catalog lost', async ({
    page,
  }) => {
    const lost = { ...row, name: 'Ya no está', catalog_id: 'Gone_Exercise' }
    const squat = { ...row, name: 'Sentadilla', catalog_id: 'Barbell_Squat' }
    await page.route('**/exercises/Barbell_Squat/**', (route) => route.fulfill({ status: 404 }))
    await mockApi(page, {
      'GET /api/routines': [{ ...gym, exercises: [press, squat, lost] }],
      'GET /api/exercises': catalog,
    })
    await page.goto('/deporte')
    const card = page.getByRole('article', { name: 'Fuerza A' })
    await expect(card.locator(`img[src^="/exercises/${press.catalog_id}/"]`)).toBeVisible()
    // The broken picture and the lost link both become the icon, never a broken image or a gap.
    await expect(card.locator('[data-picture="none"]')).toHaveCount(2)
    await expect(card.locator('img[src^="/exercises/Barbell_Squat/"]')).toHaveCount(0)
  })
})

test.describe('long guideline titles', () => {
  test.use({ viewport: { width: 375, height: 667 } })
  const title45 = 'Hombro: sin press por encima de la cabeza ya!'.slice(0, 45)
  const title80 = `${title45} y sin dominadas hasta la próxima revisión`.slice(0, 80)

  test('reads a title of two lines folded and every title whole when open', async ({ page }) => {
    await mockApi(page, {
      'GET /api/routines': [gym],
      'GET /api/guidelines': [
        { ...noJumps, title: title45 },
        { ...water, title: title80 },
      ],
    })
    await page.goto('/deporte')
    const pinned = page.getByRole('region', { name: 'Indicaciones de la semana' })
    const whole = (name: string) =>
      pinned
        .getByRole('button', { name, exact: true })
        .locator('[data-title]')
        .evaluate((element) => element.scrollHeight <= element.clientHeight + 1)
    expect(await whole(title45)).toBe(true)
    await pinned.getByRole('button', { name: title80, exact: true }).click()
    expect(await whole(title80)).toBe(true)
  })

  test('breaks a title of one long word instead of cutting it mid-letter', async ({ page }) => {
    const word = 'Contraindicaciones'.repeat(3)
    await mockApi(page, {
      'GET /api/routines': [gym],
      'GET /api/guidelines': [{ ...noJumps, title: word }],
    })
    await page.goto('/deporte')
    const text = page
      .getByRole('region', { name: 'Indicaciones de la semana' })
      .getByRole('button', { name: word })
      .locator('[data-title]')
    expect(await text.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
  })

  test('shows the whole line of the guided workout once it is open', async ({ page }) => {
    await mockApi(page, {
      'GET /api/routines': [gym],
      'GET /api/guidelines': [{ ...noJumps, title: title80, routine_ids: [gym.id] }],
    })
    await page.goto('/deporte?entreno=1')
    const screen = page.getByRole('dialog', { name: 'Entreno: Fuerza A' })
    const line = screen.getByRole('button', { name: title80 })
    const text = line.locator('[data-title]')
    // Folded, one line, so as not to push the screen down.
    expect(await text.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true)
    await line.click()
    expect(
      await text.evaluate(
        (element) =>
          element.scrollWidth <= element.clientWidth &&
          element.scrollHeight <= element.clientHeight + 1,
      ),
    ).toBe(true)
  })
})

test.describe('the tabs', () => {
  test.use({ viewport: { width: 375, height: 667 } })

  test('fit 375 px without scrolling, and each view keeps its address', async ({ page }) => {
    await mockApi(page)
    await page.goto('/deporte?v=cuerpo')
    await expect(page.getByRole('tab', { name: 'Cuerpo' })).toHaveAttribute('aria-selected', 'true')
    const tabs = page.getByRole('tablist', { name: 'Vistas de deporte' })
    expect(await tabs.evaluate((list) => list.scrollWidth - list.clientWidth)).toBe(0)
    for (const tab of await tabs.getByRole('tab').all()) {
      const box = await tab.boundingBox()
      expect(box?.x).toBeGreaterThanOrEqual(0)
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(375)
      expect(box?.height).toBeGreaterThanOrEqual(40)
      // No label cut short.
      expect(await tab.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
    }
    for (const view of ['semana', 'registro', 'rutinas', 'indicaciones']) {
      await page.goto(`/deporte?v=${view}`)
      await expect(page.getByRole('tab', { selected: true })).toHaveCount(1)
    }
  })
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 375, height: 667 } })
  const long = 'Fuerza de tren superior con mancuernas y una polea'.slice(0, 49)
  const many = {
    ...gym,
    name: long,
    exercises: pictured.map((id, place) => ({
      ...row,
      name: `Ejercicio ${place}`,
      catalog_id: id,
    })),
  }

  test("shows today's card whole, its strip and the tabs without scrolling", async ({ page }) => {
    await mockApi(page, { 'GET /api/routines': [many], 'GET /api/exercises': catalog })
    await page.goto('/deporte')
    const card = page.getByRole('region', { name: 'Hoy' })
    const start = card.getByRole('button', { name: 'Empezar' })
    await expect(start).toBeVisible()
    // At most five tiles: four pictures and the count of the rest.
    await expect(card.locator('img[src^="/exercises/"]')).toHaveCount(4)
    await expect(card.getByText('+4')).toBeVisible()
    const startBox = await start.boundingBox()
    expect(startBox?.height).toBeGreaterThanOrEqual(44)
    const nav = await page.getByRole('navigation').last().boundingBox()
    const bottom = nav?.y ?? 667
    for (const shown of [
      page.getByRole('tablist', { name: 'Vistas de deporte' }),
      days(page),
      page.getByRole('article', { name: long }),
    ]) {
      const box = await shown.boundingBox()
      expect(box && box.y >= 0 && box.y + box.height <= bottom).toBe(true)
    }
    for (const day of await days(page).getByRole('button').all()) {
      const box = await day.boundingBox()
      expect(box?.height).toBeGreaterThanOrEqual(40)
    }
  })

  for (const width of [375, 1280]) {
    test(`does not scroll sideways with long names and many exercises (${width})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 })
      const title = 'Rodilla: sin saltos ni carrera hasta nuevo aviso'.slice(0, 45)
      await mockApi(page, {
        'GET /api/routines': [many, { ...knee, name: `${long.slice(0, 40)} rodilla` }],
        'GET /api/exercises': catalog,
        'GET /api/guidelines': [
          { ...noJumps, title },
          { ...water, title: `${title.slice(0, 40)} agua` },
        ],
      })
      await page.goto('/deporte')
      await expect(
        page.getByRole('region', { name: 'Hoy' }).getByRole('button', { name: 'Empezar' }),
      ).toBeVisible()
      const pinned = page.getByRole('region', { name: 'Indicaciones de la semana' })
      await expect(pinned.getByRole('button')).toHaveCount(2)
      const overflow = await page.evaluate<number>(
        'document.documentElement.scrollWidth - document.documentElement.clientWidth',
      )
      expect(overflow).toBe(0)
    })
  }
})
