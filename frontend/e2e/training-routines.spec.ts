import { expect, test, type Page } from '@playwright/test'

import { mockApi } from './api.ts'

// The Rutinas view: each routine as a card, its exercises as rows, the long notes cut short.
const bench = 'Barbell_Bench_Press_-_Medium_Grip'
const press = {
  name: 'Press banca',
  catalog_id: bench,
  sets: 4,
  reps: '8-10',
  load: '40 kg',
  rest_seconds: 90,
  notes: 'Bajar despacio y sin rebotar la barra en el pecho',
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
const run = {
  id: 3,
  name: 'Trote',
  notes: '',
  weekdays: [1],
  target_minutes: 30,
  paused: true,
  pause_note: 'Hasta que lo diga el fisio',
  position: 2,
  exercises: [{ ...row, name: 'Trote suave', sets: null, reps: '20 min' }],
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
    steps: ['Túmbate en el banco.', 'Baja la barra y súbela.'],
    common_rank: null,
  }
}
const catalog = [fromCatalog(bench, 'Press de banca')]

const progress = [
  {
    exercise: 'Press banca',
    last: {
      day: '2026-11-27',
      sets: [
        { reps: 10, load_kg: 37.5 },
        { reps: 9, load_kg: 35 },
      ],
    },
    history: [
      { day: '2026-11-20', load_kg: 35 },
      { day: '2026-11-23', load_kg: 35 },
      { day: '2026-11-27', load_kg: 37.5 },
    ],
  },
  { exercise: 'Remo', last: null, history: [] },
]

/** The pictures a page asks for, answered with one tiny picture each. */
async function countPictures(page: Page) {
  const asked: string[] = []
  // A 1×1 GIF: any picture will do, only the asking is counted.
  const gif = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64')
  await page.route('**/exercises/**', async (route) => {
    asked.push(new URL(route.request().url()).pathname)
    await route.fulfill({ body: gif, contentType: 'image/gif' })
  })
  return asked
}

test.describe('the routines as cards', () => {
  test('shows each routine with its days, minutes, pictures and how to start it', async ({
    page,
  }) => {
    await mockApi(page, { 'GET /api/routines': [gym, run], 'GET /api/exercises': catalog })
    await page.goto('/deporte?v=rutinas')

    const card = page.getByRole('article', { name: 'Fuerza A' })
    await expect(card.getByText('L, X, V', { exact: true })).toBeVisible()
    await expect(card.getByText('45 min', { exact: true })).toBeVisible()
    await expect(card.getByText('2 ejercicios', { exact: true })).toBeVisible()
    // The linked exercise shows its picture; the other one an icon, not an empty frame.
    await expect(card.locator('img')).toHaveCount(1)
    await expect(card.locator('img')).toHaveAttribute('src', `/exercises/${bench}/1.webp`)
    await expect(card.locator('svg.lucide-dumbbell')).toHaveCount(1)
    await expect(card.getByRole('button', { name: 'Empezar' })).toBeVisible()
    await expect(card.getByText('En pausa')).toHaveCount(0)

    // On hold: a state that reads as one, not a button.
    const paused = page.getByRole('article', { name: 'Trote' })
    await expect(paused.getByText('En pausa', { exact: true })).toBeVisible()
    await expect(paused.getByRole('button', { name: 'En pausa', exact: true })).toHaveCount(0)
    // Nothing linked to the catalog: one neutral icon instead of a strip of empty tiles.
    await expect(paused.locator('img')).toHaveCount(0)
    await expect(paused.locator('svg.lucide-dumbbell')).toHaveCount(1)
    // Its reason is there once the card is opened.
    await expect(paused.getByText('Hasta que lo diga el fisio')).toBeHidden()
    await paused.getByText('Trote', { exact: true }).click()
    await expect(paused.getByText('Hasta que lo diga el fisio')).toBeVisible()
    await expect(paused.getByText('Trote suave')).toBeVisible()
  })

  test('starts the guided workout from the card, without opening it', async ({ page }) => {
    await mockApi(page, { 'GET /api/routines': [gym] })
    await page.goto('/deporte?v=rutinas')
    await page
      .getByRole('article', { name: 'Fuerza A' })
      .getByRole('button', { name: 'Empezar' })
      .click()
    await expect(page.getByRole('dialog', { name: 'Entreno: Fuerza A' })).toBeVisible()
  })

  test('opens a routine into rows of numbers, and a row into the exercise’s card', async ({
    page,
  }) => {
    await mockApi(page, {
      'GET /api/routines': [gym, run],
      'GET /api/exercises': catalog,
      'GET /api/routines/1/progress': progress,
    })
    await page.goto('/deporte?v=rutinas')
    const exercises = page.getByRole('list', { name: 'Ejercicios de Fuerza A' })
    await expect(exercises).toBeHidden()
    // The button beside «Empezar» opens and folds it too.
    await page.getByRole('button', { name: 'Ver Fuerza A' }).click()
    await expect(exercises).toBeVisible()
    await page.getByRole('button', { name: 'Plegar Fuerza A' }).click()
    await expect(exercises).toBeHidden()
    await page.getByText('Fuerza A', { exact: true }).click()
    await expect(page.getByRole('button', { name: 'Plegar Fuerza A' })).toHaveAttribute(
      'aria-expanded',
      'true',
    )

    const items = exercises.getByRole('listitem')
    await expect(items).toHaveCount(2)
    const first = items.first()
    await expect(first).toContainText('Press banca')
    // Each number is read with what it is.
    for (const figure of ['Series: 4 × 8-10', 'Carga: 40 kg', 'Descanso: 90 s']) {
      await expect(first).toContainText(figure)
    }
    await expect(first).toContainText('Última vez: 27 nov · 37,5 kg')
    await expect(first.locator('img')).toHaveCount(1)
    // The note is in the exercise's card, never in the list.
    await expect(page.getByText(press.notes)).toHaveCount(0)
    // Without history: only what is planned; not linked: an icon.
    const second = items.last()
    await expect(second).toContainText('Series: 3 × 12')
    await expect(second).not.toContainText('Última vez')
    await expect(second.locator('img')).toHaveCount(0)
    await expect(second.locator('svg.lucide-dumbbell')).toHaveCount(1)
    const box = await first.getByRole('button').boundingBox()
    expect(box?.height).toBeGreaterThanOrEqual(48)

    await first.getByRole('button').click()
    const sheet = page.getByRole('dialog', { name: 'Press banca' })
    await expect(sheet.getByText(press.notes)).toBeVisible()
    await expect(sheet.getByText('Túmbate en el banco.')).toBeVisible()
    const lastTime = sheet.getByRole('region', { name: 'Última vez · 27 nov' })
    await expect(lastTime.getByRole('listitem')).toHaveText(['10 × 37,5 kg', '9 × 35 kg'])
    await expect(
      sheet.getByRole('img', { name: 'Carga de Press banca: de 35 kg a 37,5 kg' }),
    ).toBeVisible()
    await sheet.getByRole('button', { name: 'Cerrar' }).click()
    await expect(sheet).toBeHidden()

    // Remo has nothing more to show (no catalog, no note, no history): not a button, no arrow.
    await expect(second.getByRole('button')).toHaveCount(0)
    await expect(second.locator('svg.lucide-chevron-right')).toHaveCount(0)
    await expect(second.getByRole('img')).toHaveCount(0)
  })

  test('shows an icon when a picture fails or its exercise left the catalog', async ({ page }) => {
    await mockApi(page, {
      'GET /api/routines': [
        { ...gym, exercises: [press, { ...row, catalog_id: 'Gone_From_The_Catalog' }] },
      ],
      'GET /api/exercises': catalog,
    })
    await page.route('**/exercises/**', (route) => route.fulfill({ status: 404 }))
    await page.goto('/deporte?v=rutinas')
    const card = page.getByRole('article', { name: 'Fuerza A' })
    await expect(card.locator('svg.lucide-dumbbell')).toHaveCount(2)
    await expect(card.locator('img')).toHaveCount(0)
    await page.getByText('Fuerza A', { exact: true }).click()
    const items = page.getByRole('list', { name: 'Ejercicios de Fuerza A' }).getByRole('listitem')
    await expect(items.locator('svg.lucide-dumbbell')).toHaveCount(2)
    await expect(items.locator('img')).toHaveCount(0)
  })

  test('opens the card of an exercise only when it has something to show', async ({ page }) => {
    const plank = { ...row, name: 'Plancha', reps: '30 s', notes: 'Sin hundir la cadera' }
    const curl = { ...row, name: 'Curl', catalog_id: bench }
    const squat = { ...row, name: 'Sentadilla' }
    await mockApi(page, {
      'GET /api/routines': [{ ...gym, exercises: [plank, curl, squat, row] }],
      'GET /api/exercises': catalog,
      'GET /api/routines/1/progress': [
        { exercise: 'Plancha', last: null, history: [] },
        { exercise: 'Curl', last: null, history: [] },
        {
          exercise: 'Sentadilla',
          last: { day: '2026-11-27', sets: [{ reps: 12, load_kg: null }] },
          history: [],
        },
        { exercise: 'Remo', last: null, history: [] },
      ],
    })
    await page.goto('/deporte?v=rutinas')
    await page.getByText('Fuerza A', { exact: true }).click()
    const items = page.getByRole('list', { name: 'Ejercicios de Fuerza A' }).getByRole('listitem')
    // A note, the catalog or a last session: each one is worth opening.
    for (const [place, name] of [
      [0, 'Plancha'],
      [1, 'Curl'],
      [2, 'Sentadilla'],
    ] as const) {
      const item = items.nth(place)
      await expect(item.locator('svg.lucide-chevron-right')).toHaveCount(1)
      await item.getByRole('button').click()
      const sheet = page.getByRole('dialog', { name })
      await expect(sheet).toBeVisible()
      await sheet.getByRole('button', { name: 'Cerrar' }).click()
      await expect(sheet).toBeHidden()
    }
    await expect(page.getByRole('dialog', { name: 'Plancha' })).toBeHidden()
    // Nothing behind it: a plain row, with its numbers still there.
    const plain = items.nth(3)
    await expect(plain.getByRole('button')).toHaveCount(0)
    await expect(plain.locator('svg.lucide-chevron-right')).toHaveCount(0)
    await expect(plain).toContainText('Series: 3 × 12')
  })

  test('cuts long notes to two lines with «más», and leaves short ones whole', async ({ page }) => {
    const long = `${'Calentar bien los hombros antes de empezar con las series. '.repeat(5)}Fin.`
    await mockApi(page, {
      'GET /api/routines': [
        { ...gym, notes: long },
        { ...run, pause_note: long },
        { ...run, id: 4, name: 'Movilidad', paused: false, notes: 'Por la mañana' },
      ],
    })
    await page.goto('/deporte?v=rutinas')

    for (const name of ['Fuerza A', 'Trote']) {
      const card = page.getByRole('article', { name })
      await card.getByText(name, { exact: true }).click()
      const note = card.getByText(long)
      const cut = (await note.boundingBox())?.height ?? 0
      // Cut, it is exactly two lines.
      const line = await note.evaluate((element) =>
        parseFloat(getComputedStyle(element).lineHeight),
      )
      expect(Math.abs(cut - 2 * line)).toBeLessThanOrEqual(2)
      const more = await card.getByRole('button', { name: 'más' }).boundingBox()
      expect(more?.width).toBeGreaterThanOrEqual(40)
      expect(more?.height).toBeGreaterThanOrEqual(40)
      await card.getByRole('button', { name: 'más' }).click()
      await expect(card.getByRole('button', { name: 'menos' })).toHaveAttribute(
        'aria-expanded',
        'true',
      )
      expect((await note.boundingBox())?.height ?? 0).toBeGreaterThan(cut * 1.5)
      await card.getByRole('button', { name: 'menos' }).click()
      await expect(card.getByRole('button', { name: 'más' })).toBeVisible()
    }

    const short = page.getByRole('article', { name: 'Movilidad' })
    await short.getByText('Movilidad', { exact: true }).click()
    await expect(short.getByText('Por la mañana')).toBeVisible()
    await expect(short.getByRole('button', { name: /^(más|menos)$/ })).toHaveCount(0)
  })

  test('asks for one picture per exercise when opened, and none of the closed ones', async ({
    page,
  }) => {
    const ids = Array.from({ length: 12 }, (_, place) => `Exercise_${place + 1}`)
    const asked = await countPictures(page)
    await mockApi(page, {
      'GET /api/routines': [
        { ...gym, exercises: ids.map((id) => ({ ...row, name: id, catalog_id: id })) },
        { ...run, id: 5, name: 'Otra', exercises: [{ ...row, catalog_id: 'Other_One' }] },
      ],
      'GET /api/exercises': [...ids, 'Other_One'].map((id) => fromCatalog(id, id)),
    })
    await page.goto('/deporte?v=rutinas')
    const card = page.getByRole('article', { name: 'Fuerza A' })
    // Four pictures and the count of the rest.
    await expect(card.locator('img')).toHaveCount(4)
    await expect(card.getByText('+8', { exact: true })).toBeVisible()

    await page.getByText('Fuerza A', { exact: true }).click()
    const items = page.getByRole('list', { name: 'Ejercicios de Fuerza A' }).getByRole('listitem')
    await expect(items).toHaveCount(12)
    for (const item of await items.all()) await item.scrollIntoViewIfNeeded()
    await expect.poll(() => new Set(asked).size).toBe(13)
    // One picture per exercise (the movement), never its first one too.
    expect(asked.filter((path) => path.endsWith('/0.webp'))).toEqual([])
    expect(new Set(asked)).toEqual(
      new Set([...ids, 'Other_One'].map((id) => `/exercises/${id}/1.webp`)),
    )
  })
})

test.describe('the routines on a phone and on a wide screen', () => {
  test('shows two whole cards at 375×667 without scrolling', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 })
    // Two routines with pictures, the second on hold: the tallest cards there are.
    const legs = { ...gym, id: 6, name: 'Fuerza de pierna', paused: true, pause_note: 'Fisio' }
    await mockApi(page, { 'GET /api/routines': [gym, legs], 'GET /api/exercises': catalog })
    await page.goto('/deporte?v=rutinas')
    // Whole, and clear of the bar of sections at the bottom.
    const bar = await page.getByRole('navigation').last().boundingBox()
    for (const name of ['Fuerza A', 'Fuerza de pierna']) {
      const card = page.getByRole('article', { name })
      await expect(card).toBeInViewport({ ratio: 1 })
      const box = await card.boundingBox()
      expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(bar?.y ?? 0)
    }
    const start = await page
      .getByRole('article', { name: 'Fuerza A' })
      .getByRole('button', { name: 'Empezar' })
      .boundingBox()
    expect(start?.height).toBeGreaterThanOrEqual(44)
    for (const name of ['Editar Fuerza A', 'Ver Fuerza A', 'Nueva rutina']) {
      const box = await page.getByRole('button', { name }).boundingBox()
      expect(box?.height).toBeGreaterThanOrEqual(40)
      expect(box?.width).toBeGreaterThanOrEqual(40)
    }
  })

  test('keeps a row of an opened routine short, its numbers on one line', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 })
    const fly = { ...press, name: 'Aperturas', load: '18 kg' }
    await mockApi(page, {
      'GET /api/routines': [{ ...gym, exercises: [fly, { ...fly, name: 'Cruce' }] }],
      'GET /api/exercises': catalog,
      'GET /api/routines/1/progress': [progress[0], { exercise: 'Cruce', last: null, history: [] }],
    })
    await page.goto('/deporte?v=rutinas')
    await page.getByText('Fuerza A', { exact: true }).click()
    const items = page.getByRole('list', { name: 'Ejercicios de Fuerza A' }).getByRole('listitem')
    for (const item of [items.first(), items.last()]) {
      const tops = await Promise.all(
        ['4 × 8-10', '18 kg', '90 s'].map(
          async (text) => (await item.getByText(text, { exact: true }).boundingBox())?.y ?? -1,
        ),
      )
      expect(new Set(tops.map(Math.round)).size, 'figures on one line').toBe(1)
    }
    // Without a last session, one line of numbers; with one, it may take a second line.
    expect((await items.last().boundingBox())?.height ?? 0).toBeLessThanOrEqual(76)
    expect((await items.first().boundingBox())?.height ?? 0).toBeLessThanOrEqual(96)
  })

  test('gives a long name the whole width, with «En pausa» among the chips', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 })
    const name = 'Fuerza de tren superior con trabajo de equilibrio'
    await mockApi(page, {
      'GET /api/routines': [{ ...run, name, exercises: [press] }],
      'GET /api/exercises': catalog,
    })
    await page.goto('/deporte?v=rutinas')
    const card = page.getByRole('article', { name })
    const title = await card.getByText(name, { exact: true }).boundingBox()
    const paused = await card.getByText('En pausa', { exact: true }).boundingBox()
    const days = await card.getByText('L', { exact: true }).boundingBox()
    // Below the name, on the line of the chips; the name in at most two lines.
    expect(paused?.y ?? 0).toBeGreaterThanOrEqual((title?.y ?? 0) + (title?.height ?? 0))
    expect(
      Math.abs(
        (paused?.y ?? 0) + (paused?.height ?? 0) / 2 - ((days?.y ?? 0) + (days?.height ?? 0) / 2),
      ),
    ).toBeLessThanOrEqual(4)
    expect(title?.height ?? 0).toBeLessThanOrEqual(60)
  })

  test('puts the cards in two columns on a wide screen', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await mockApi(page, { 'GET /api/routines': [gym, run] })
    await page.goto('/deporte?v=rutinas')
    const left = await page.getByRole('article', { name: 'Fuerza A' }).boundingBox()
    const right = await page.getByRole('article', { name: 'Trote' }).boundingBox()
    expect(right?.y).toBe(left?.y)
    expect(right?.x ?? 0).toBeGreaterThan((left?.x ?? 0) + (left?.width ?? 0))
    // A routine with nothing linked keeps its name where the others have it.
    const names = await Promise.all(
      ['Fuerza A', 'Trote'].map(
        async (name) => (await page.getByText(name, { exact: true }).boundingBox())?.x ?? 0,
      ),
    )
    expect(names[1] - (right?.x ?? 0)).toBeCloseTo(names[0] - (left?.x ?? 0), 0)
  })

  for (const width of [375, 1280]) {
    test(`stays as wide as the window with long names, figures and notes (${width})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: width === 375 ? 667 : 800 })
      const longName = 'Remo con cuerda en polea para deltoides posterior'
      expect(longName).toHaveLength(49)
      const heavy = {
        name: longName,
        catalog_id: bench,
        sets: 4,
        reps: '8-10 por lado',
        load: '22,5 kg por lado',
        rest_seconds: 120,
        notes: 'x'.repeat(300),
      }
      const exercises = Array.from({ length: 12 }, (_, place) =>
        place % 2 ? heavy : { ...heavy, catalog_id: null },
      )
      const routine = {
        ...gym,
        id: 7,
        name: 'Fuerza de tren superior con trabajo de equilibrio',
        notes: 'Nota '.repeat(60).trim(),
        weekdays: [1, 2, 3, 4, 5, 6, 7],
        target_minutes: 120,
        paused: true,
        pause_note: 'Motivo '.repeat(43).trim(),
        exercises,
      }
      expect(routine.name).toHaveLength(49)
      await mockApi(page, {
        'GET /api/routines': [routine, gym],
        'GET /api/exercises': catalog,
        'GET /api/routines/7/progress': exercises.map(() => progress[0]),
      })
      await page.goto('/deporte?v=rutinas')
      const card = page.getByRole('article', { name: routine.name })
      await expect(card).toBeVisible()
      const sideways = () =>
        page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        )
      expect(await sideways()).toBe(0)
      await page.getByText(routine.name, { exact: true }).click()
      await card.getByRole('button', { name: 'más' }).first().click()
      await expect(
        page.getByRole('list', { name: `Ejercicios de ${routine.name}` }).getByRole('listitem'),
      ).toHaveCount(12)
      expect(await sideways()).toBe(0)
      const box = await card.boundingBox()
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(width)
    })
  }
})
