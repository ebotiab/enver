import { expect, test, type Locator, type Page } from '@playwright/test'

import { mockApi, NOW, TODAY } from './api.ts'

// TODAY is Monday 30 November 2026: the week on screen runs from 30 nov to 6 dic.
const press = {
  name: 'Press banca',
  sets: 4,
  reps: '8-10',
  load: '40 kg',
  rest_seconds: 90,
  notes: 'Bajar despacio',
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
  weekdays: [1],
  target_minutes: 30,
  paused: true,
  pause_note: 'Hasta que lo diga el fisio',
  position: 2,
  exercises: [],
}

/** Part of the exercise catalog (GET /api/exercises), with pictures that exist in public/. */
function fromCatalog(
  id: string,
  name: string,
  muscle: string,
  equipment: string,
  common_rank: number | null = null,
) {
  return {
    id,
    name,
    name_en: id.replaceAll('_', ' '),
    primary_muscles: [muscle],
    secondary_muscles: [],
    equipment,
    level: 'principiante',
    category: 'fuerza',
    images: [`/exercises/${id}/0.webp`, `/exercises/${id}/1.webp`],
    steps: ['Colócate.', 'Haz el movimiento y vuelve.'],
    common_rank,
  }
}
const longest = 'Remo con cuerda en polea para deltoides posterior'
const catalog = [
  fromCatalog('Plank', 'Plancha', 'abdominales', 'peso corporal', 35),
  // Not a common exercise: the shortest "press" name, which comes after the common ones.
  fromCatalog('JM_Press', 'Press JM', 'tríceps', 'barra'),
  // Its last picture stands tall (453×680).
  fromCatalog('Svend_Press', 'Press Svend', 'pecho', 'otro'),
  fromCatalog('Dumbbell_Bench_Press', 'Press de banca con mancuernas', 'pecho', 'mancuernas', 7),
  fromCatalog('Barbell_Bench_Press_-_Medium_Grip', 'Press de banca', 'pecho', 'barra', 1),
  fromCatalog('Standing_Military_Press', 'Press militar de pie con barra', 'hombros', 'barra', 4),
  fromCatalog('Barbell_Squat', 'Sentadilla con barra', 'cuádriceps', 'barra', 2),
  fromCatalog('Barbell_Curl', 'Curl de bíceps con barra', 'bíceps', 'barra', 15),
  fromCatalog('Barbell_Deadlift', 'Peso muerto', 'lumbares', 'barra', 3),
  fromCatalog('Cable_Rope_Rear-Delt_Rows', longest, 'hombros', 'polea'),
]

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

test.describe('the week', () => {
  test('shows a planned routine as pending and logs it', async ({ page }) => {
    const api = await mockApi(page, { 'GET /api/routines': [gym, run] })
    await page.goto('/deporte')
    await expect(page.getByRole('heading', { name: 'Deporte' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Semana del 30 nov al 6 dic' })).toBeVisible()
    // Three gym days; the paused run is not asked for.
    await expect(page.getByText('0 de 3 sesiones')).toBeVisible()

    const today = page.getByRole('listitem').filter({ hasText: 'Fuerza A' }).first()
    await expect(today).toContainText('2 ejercicios, unos 45 min')
    await today.getByRole('button', { name: 'Registrar' }).click()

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
    await expect(page.getByRole('button', { name: 'Fuerza A Hecho, 45 min' })).toBeVisible()
    await expect(page.getByText('1 de 3 sesiones, 45 min')).toBeVisible()
  })

  test('shows a paused routine with its pause note and nothing to log', async ({ page }) => {
    await mockApi(page, { 'GET /api/routines': [gym, run] })
    await page.goto('/deporte')
    const paused = page.getByRole('listitem').filter({ hasText: 'Trote' })
    await expect(paused).toContainText('Hasta que lo diga el fisio')
    await expect(paused.getByRole('button')).toHaveCount(0)
    // The only thing to log today is the gym session.
    await expect(page.getByRole('button', { name: 'Registrar', exact: true })).toHaveCount(1)
  })

  test('keeps routines apart: logging one leaves the other pending', async ({ page }) => {
    const api = await mockApi(page, {
      'GET /api/routines': [gym, knee],
      'GET /api/workouts': [
        gymToday,
        { ...gymToday, id: 11, routine_id: null, title: 'Paseo', minutes: 30, effort: null },
      ],
    })
    await page.goto('/deporte')
    // Three gym days and seven knee days; the walk only adds its minutes.
    await expect(page.getByText('1 de 10 sesiones, 75 min')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Paseo Hecho, 30 min' })).toBeVisible()
    const kneeToday = page.getByRole('listitem').filter({ hasText: 'Rodilla' }).first()
    await expect(kneeToday.getByRole('button', { name: 'Registrar' })).toBeVisible()

    await page.getByRole('button', { name: 'Fuerza A Hecho, 45 min' }).click()
    const form = page.getByRole('dialog', { name: 'Editar entreno' })
    await expect(form.getByLabel('Esfuerzo')).toHaveValue('7')
    await form.getByLabel('Resultado').selectOption('Adaptado')
    await form.getByRole('button', { name: 'Guardar' }).click()
    await expect(form).toBeHidden()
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

  test('logs a past day late and comes back to this week', async ({ page }) => {
    await mockApi(page, { 'GET /api/routines': [gym] })
    await page.goto('/deporte')
    await expect(page.getByRole('button', { name: 'Esta semana' })).toBeHidden()
    await page.getByRole('button', { name: 'Semana anterior' }).click()
    await expect(page.getByRole('heading', { name: 'Semana del 23 nov al 29 nov' })).toBeVisible()
    const missed = page.getByRole('button', { name: 'Fuerza A Sin registrar' })
    await expect(missed).toHaveCount(3)
    await missed.first().click()
    const form = page.getByRole('dialog', { name: 'Registrar entreno' })
    await expect(form.getByLabel('Día')).toHaveValue('2026-11-23')
    await form.getByRole('button', { name: 'Cerrar' }).click()

    await page.getByRole('button', { name: 'Esta semana' }).click()
    await expect(page.getByRole('heading', { name: 'Semana del 30 nov al 6 dic' })).toBeVisible()
  })

  test('offers to create a routine when there is nothing to plan', async ({ page }) => {
    await mockApi(page)
    await page.goto('/deporte')
    await expect(page.getByText('Todavía no tienes rutinas.')).toBeVisible()
    await page.getByRole('button', { name: 'Crear una rutina' }).click()
    await expect(page.getByRole('tab', { name: 'Rutinas' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
  })
})

test.describe('the log', () => {
  test('lists the workouts by week and opens one to edit it', async ({ page }) => {
    const api = await mockApi(page, {
      'GET /api/routines': [gym],
      'GET /api/workouts': [
        { ...gymToday, id: 21, day: '2026-11-27', minutes: 50, pain: 1 },
        { ...gymToday, id: 20, day: '2026-11-18', routine_id: null, title: 'Paseo', effort: null },
      ],
    })
    await page.goto('/deporte?v=registro')
    await expect(page.getByRole('heading', { name: 'Semana del 23 nov al 29 nov' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Semana del 16 nov al 22 nov' })).toBeVisible()
    await expect(
      page.getByRole('button', { name: 'Paseo mié 18 nov, Hecho, 45 min' }),
    ).toBeVisible()

    await page
      .getByRole('button', { name: 'Fuerza A vie 27 nov, Hecho, 50 min, esfuerzo 7, dolor 1' })
      .click()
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
    const entry = page.getByRole('button', { name: /^Fuerza A lun 30 nov, 18:05 – 18:51, Hecho/ })
    await expect(entry).toBeVisible()

    await entry.click()
    const form = page.getByRole('dialog', { name: 'Editar entreno' })
    await expect(form.getByText('Horario: 18:05 – 18:51')).toBeVisible()
    await form.getByLabel('Esfuerzo').fill('6')
    await form.getByRole('button', { name: 'Guardar' }).click()
    await expect(form).toBeHidden()
    expect(api.sent('PUT /api/workouts/22')).toMatchObject([
      { effort: 6, minutes: 46, started_at: timed.started_at, ended_at: timed.ended_at },
    ])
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
})

test.describe('the routines', () => {
  test('lists a routine with its exercises', async ({ page }) => {
    await mockApi(page, { 'GET /api/routines': [gym, run] })
    await page.goto('/deporte?v=rutinas')
    await expect(page.getByText('L, X, V, 45 min')).toBeVisible()
    await expect(page.getByText('En pausa')).toBeVisible()

    const exercises = page.getByRole('list', { name: 'Ejercicios de Fuerza A' })
    await expect(exercises).toBeHidden()
    await page.getByText('Fuerza A', { exact: true }).click()
    const items = exercises.getByRole('listitem')
    await expect(items).toContainText(['Press banca', 'Remo'])
    await expect(items.first()).toContainText('4 × 8-10, 40 kg, descanso 90 s')
    await expect(items.first()).toContainText('Bajar despacio')
    await expect(items.last()).toContainText('3 × 12')
  })

  test('saves an edit by sending the whole routine, keeping its catalog links', async ({
    page,
  }) => {
    // The press is linked to the exercise catalog: editing the routine must not unlink it.
    const linkedPress = { ...press, catalog_id: 'Barbell_Bench_Press_-_Medium_Grip' }
    const api = await mockApi(page, {
      'GET /api/routines': [{ ...gym, exercises: [linkedPress, row] }, run],
    })
    await page.goto('/deporte?v=rutinas')
    await page.getByRole('button', { name: 'Editar Fuerza A' }).click()
    const form = page.getByRole('dialog', { name: 'Editar rutina' })
    await expect(form.getByLabel('Rutina')).toHaveValue('Fuerza A')
    await expect(form.getByLabel('Lunes')).toBeChecked()
    await form.getByLabel('Martes').check()
    await form.getByLabel('Viernes').uncheck()
    await form.getByLabel('Duración prevista').fill('50')

    // A new exercise opens the catalog; a name it does not have is taken as typed.
    await form.getByRole('button', { name: 'Añadir ejercicio' }).click()
    const picker = page.getByRole('dialog', { name: 'Elegir ejercicio' })
    await picker.getByRole('searchbox', { name: 'Buscar ejercicio' }).fill('Plancha')
    await picker.getByRole('button', { name: 'Usar «Plancha» tal cual' }).click()
    await expect(picker).toBeHidden()
    const added = form.getByRole('group', { name: 'Ejercicio 3' })
    await expect(added.getByLabel('Nombre')).toHaveValue('Plancha')
    await added.getByLabel('Repeticiones').fill('30 s')
    await added.getByLabel('Descanso').fill('45')
    await form.getByRole('button', { name: 'Subir el ejercicio 3' }).click()
    await expect(form.getByRole('group', { name: 'Ejercicio 2' }).getByLabel('Nombre')).toHaveValue(
      'Plancha',
    )
    await form.getByRole('button', { name: 'Quitar el ejercicio 3' }).click()
    await form.getByRole('button', { name: 'Guardar' }).click()

    await expect(form).toBeHidden()
    expect(api.sent('PUT /api/routines/1')).toEqual([
      {
        name: 'Fuerza A',
        notes: '',
        weekdays: [1, 2, 3],
        target_minutes: 50,
        paused: false,
        pause_note: '',
        position: 0,
        exercises: [
          linkedPress,
          {
            name: 'Plancha',
            sets: null,
            reps: '30 s',
            load: '',
            rest_seconds: 45,
            notes: '',
            catalog_id: null,
          },
        ],
      },
    ])
  })

  test('chooses an exercise from the catalog with a few letters and a picture', async ({
    page,
  }) => {
    const api = await mockApi(page, {
      'GET /api/routines': [gym, run],
      'GET /api/exercises': catalog,
    })
    await page.goto('/deporte?v=rutinas')
    await page.getByRole('button', { name: 'Nueva rutina' }).click()
    const form = page.getByRole('dialog', { name: 'Nueva rutina' })
    await form.getByLabel('Rutina').fill('Empuje')
    await form.getByRole('button', { name: 'Añadir ejercicio' }).click()

    const picker = page.getByRole('dialog', { name: 'Elegir ejercicio' })
    const search = picker.getByRole('searchbox', { name: 'Buscar ejercicio' })
    await expect(search).toBeFocused()
    const results = picker
      .getByRole('list', { name: 'Ejercicios del catálogo' })
      .getByRole('listitem')
    // Before typing, the common exercises, the most common first, to choose by their picture.
    await expect(results).toHaveText([
      /^Press de banca/,
      /^Sentadilla con barra/,
      /^Peso muerto/,
      /^Press militar/,
      /^Press de banca con mancuernas/,
      /^Curl de bíceps/,
      /^Plancha/,
    ])
    await expect(picker.getByRole('button', { name: /tal cual/ })).toBeHidden()

    // No accents, no capitals: the common presses first, the most common first, each with its
    // picture, the movement.
    await search.fill('press')
    await expect(results).toHaveText([
      /^Press de banca/,
      /^Press militar/,
      /^Press de banca con mancuernas/,
      /^Press JM/,
      /^Press Svend/,
    ])
    await expect(results.first().locator('img')).toHaveAttribute(
      'src',
      '/exercises/Barbell_Bench_Press_-_Medium_Grip/1.webp',
    )
    await expect(results.locator('img:not([aria-hidden])')).toHaveCount(5)
    // "Use it as typed" waits after the third, in reach.
    const own = picker.getByRole('button', { name: 'Usar «press» tal cual' })
    await expect(own).toBeVisible()
    const [third, ownBox, fourth] = await Promise.all([
      results.nth(2).boundingBox(),
      own.boundingBox(),
      results.nth(3).boundingBox(),
    ])
    expect(ownBox!.y).toBeGreaterThan(third!.y)
    expect(ownBox!.y).toBeLessThan(fourth!.y)

    // Filters narrow it down: a muscle and a kind of equipment, opened and tapped.
    await picker.getByRole('button', { name: 'Músculo', exact: true }).click()
    await picker.getByRole('button', { name: 'Hombros', exact: true }).click()
    await expect(picker.getByRole('button', { name: 'Hombros', exact: true })).toBeHidden()
    await expect(results).toHaveText([/^Press militar/])
    await picker.getByRole('button', { name: 'Músculo: Hombros' }).click()
    await picker.getByRole('button', { name: 'Hombros', exact: true }).click()
    await expect(picker.getByRole('button', { name: 'Músculo', exact: true })).toBeVisible()
    await picker.getByRole('button', { name: 'Material', exact: true }).click()
    await picker.getByRole('button', { name: 'Mancuernas', exact: true }).click()
    await expect(picker.getByRole('button', { name: 'Material: Mancuernas' })).toBeVisible()
    await expect(results).toHaveText([/^Press de banca con mancuernas/])
    await picker.getByRole('button', { name: 'Press de banca con mancuernas' }).click()

    await expect(picker).toBeHidden()
    const exercise = form.getByRole('group', { name: 'Ejercicio 1' })
    await expect(exercise.getByLabel('Nombre')).toHaveValue('Press de banca con mancuernas')
    await expect(exercise.locator('img')).toHaveAttribute(
      'src',
      '/exercises/Dumbbell_Bench_Press/1.webp',
    )
    await exercise.getByLabel('Series').fill('4')
    await form.getByRole('button', { name: 'Crear rutina' }).click()

    await expect(form).toBeHidden()
    expect(api.sent('POST /api/routines')).toEqual([
      expect.objectContaining({
        name: 'Empuje',
        exercises: [
          {
            name: 'Press de banca con mancuernas',
            sets: 4,
            reps: '',
            load: '',
            rest_seconds: null,
            notes: '',
            catalog_id: 'Dumbbell_Bench_Press',
          },
        ],
      }),
    ])
  })

  test('shows a tall picture whole and a wide one filling its frame', async ({ page }) => {
    await mockApi(page, { 'GET /api/routines': [gym], 'GET /api/exercises': catalog })
    await page.goto('/deporte?v=rutinas')
    await page.getByRole('button', { name: 'Editar Fuerza A' }).click()
    await page.getByRole('button', { name: 'Elegir del catálogo el ejercicio 2' }).click()
    const picker = page.getByRole('dialog', { name: 'Elegir ejercicio' })
    await picker.getByRole('searchbox').fill('press')
    const fit = (name: string) =>
      picker
        .getByRole('button', { name, exact: true })
        .locator('img:not([aria-hidden])')
        .evaluate((img) => getComputedStyle(img).objectFit)
    await expect.poll(() => fit('Press Svend')).toBe('contain')
    await expect.poll(() => fit('Press de banca')).toBe('cover')
  })

  test('shows every exercise before typing when the catalog marks none as common', async ({
    page,
  }) => {
    // A catalog kept from before the common ones were marked must not leave the picker empty.
    const old = catalog.map((exercise) => ({ ...exercise, common_rank: undefined }))
    await mockApi(page, { 'GET /api/routines': [gym], 'GET /api/exercises': old })
    await page.goto('/deporte?v=rutinas')
    await page.getByRole('button', { name: 'Editar Fuerza A' }).click()
    await page.getByRole('button', { name: 'Añadir ejercicio' }).click()
    const picker = page.getByRole('dialog', { name: 'Elegir ejercicio' })
    await expect(picker.getByRole('listitem')).toHaveCount(catalog.length)
  })

  test('closes the catalog without a choice and drops the exercise just added', async ({
    page,
  }) => {
    const api = await mockApi(page, { 'GET /api/routines': [gym], 'GET /api/exercises': catalog })
    await page.goto('/deporte?v=rutinas')
    await page.getByRole('button', { name: 'Editar Fuerza A' }).click()
    const form = page.getByRole('dialog', { name: 'Editar rutina' })
    await form.getByRole('button', { name: 'Añadir ejercicio' }).click()
    const picker = page.getByRole('dialog', { name: 'Elegir ejercicio' })
    await picker.getByRole('button', { name: 'Cerrar' }).click()

    // The routine's form stays open, without an empty exercise that would stop it saving.
    await expect(picker).toBeHidden()
    await expect(form.getByRole('group', { name: 'Ejercicio 3' })).toBeHidden()
    await form.getByRole('button', { name: 'Guardar' }).click()
    await expect(form).toBeHidden()
    const [sent] = api.sent('PUT /api/routines/1') as { exercises: unknown[] }[]
    expect(sent?.exercises).toHaveLength(2)
  })

  test('names an exercise the catalog does not have', async ({ page }) => {
    const api = await mockApi(page, { 'GET /api/routines': [gym], 'GET /api/exercises': catalog })
    await page.goto('/deporte?v=rutinas')
    await page.getByRole('button', { name: 'Editar Fuerza A' }).click()
    const form = page.getByRole('dialog', { name: 'Editar rutina' })
    await form.getByRole('button', { name: 'Añadir ejercicio' }).click()
    const picker = page.getByRole('dialog', { name: 'Elegir ejercicio' })
    await picker.getByRole('searchbox', { name: 'Buscar ejercicio' }).fill('Caminata nórdica')
    await expect(picker.getByText('Nada así en el catálogo.')).toBeVisible()
    await picker.getByRole('button', { name: 'Usar «Caminata nórdica» tal cual' }).click()

    await expect(picker).toBeHidden()
    const added = form.getByRole('group', { name: 'Ejercicio 3' })
    await expect(added.getByLabel('Nombre')).toHaveValue('Caminata nórdica')
    await expect(added.getByText('¿Es este?')).toBeHidden()
    await form.getByRole('button', { name: 'Guardar' }).click()

    await expect(form).toBeHidden()
    const [sent] = api.sent('PUT /api/routines/1') as { exercises: unknown[] }[]
    expect(sent?.exercises.at(-1)).toEqual({
      name: 'Caminata nórdica',
      sets: null,
      reps: '',
      load: '',
      rest_seconds: null,
      notes: '',
      catalog_id: null,
    })
  })

  test('offers to link an exercise named by hand to one of the catalog like it', async ({
    page,
  }) => {
    const plank = { name: 'plancha', sets: 3, reps: '40 s', load: '', rest_seconds: 45, notes: '' }
    const api = await mockApi(page, {
      'GET /api/routines': [{ ...gym, exercises: [press, row, plank] }],
      'GET /api/exercises': catalog,
    })
    await page.goto('/deporte?v=rutinas')
    await page.getByRole('button', { name: 'Editar Fuerza A' }).click()
    const form = page.getByRole('dialog', { name: 'Editar rutina' })

    // "Press banca" is the catalog's "Press de banca"; "Remo" is like no exercise in particular.
    const first = form.getByRole('group', { name: 'Ejercicio 1' })
    await expect(first.getByText('¿Es este?')).toBeVisible()
    await expect(first.getByText('Press de banca', { exact: true })).toBeVisible()
    await expect(first.locator('img:not([aria-hidden])')).toHaveAttribute(
      'src',
      '/exercises/Barbell_Bench_Press_-_Medium_Grip/1.webp',
    )
    await expect(
      form.getByRole('group', { name: 'Ejercicio 2' }).getByText('¿Es este?'),
    ).toBeHidden()
    const third = form.getByRole('group', { name: 'Ejercicio 3' })
    await expect(third.getByText('Plancha', { exact: true })).toBeVisible()

    await first.getByRole('button', { name: 'Enlazar con Press de banca' }).click()
    await expect(first.getByText('¿Es este?')).toBeHidden()
    await expect(first.getByLabel('Nombre')).toHaveValue('Press banca')
    await expect(first.locator('img:not([aria-hidden])')).toHaveCount(1)
    // Turned down, it stays as it was: nothing links by itself.
    await third.getByRole('button', { name: 'No es este' }).click()
    await expect(third.getByText('¿Es este?')).toBeHidden()
    await form.getByRole('button', { name: 'Guardar' }).click()

    await expect(form).toBeHidden()
    const [sent] = api.sent('PUT /api/routines/1') as { exercises: unknown[] }[]
    expect(sent?.exercises).toEqual([
      { ...press, catalog_id: 'Barbell_Bench_Press_-_Medium_Grip' },
      { ...row, catalog_id: null },
      { ...plank, catalog_id: null },
    ])
  })

  test('links an exercise that has a name without renaming it, and offers the catalog’s', async ({
    page,
  }) => {
    // Its history follows its name: choosing it in the catalog must not change it silently.
    const api = await mockApi(page, {
      'GET /api/routines': [{ ...gym, exercises: [row, press] }],
      'GET /api/exercises': catalog,
    })
    await page.goto('/deporte?v=rutinas')
    await page.getByRole('button', { name: 'Editar Fuerza A' }).click()
    const form = page.getByRole('dialog', { name: 'Editar rutina' })
    const picker = page.getByRole('dialog', { name: 'Elegir ejercicio' })

    await page.getByRole('button', { name: 'Elegir del catálogo el ejercicio 2' }).click()
    await expect(picker.getByRole('searchbox')).toHaveValue('Press banca')
    await picker.getByRole('button', { name: 'Press de banca', exact: true }).click()
    const second = form.getByRole('group', { name: 'Ejercicio 2' })
    await expect(second.getByLabel('Nombre', { exact: true })).toHaveValue('Press banca')
    await expect(second.getByText('¿Llamarlo así?')).toBeVisible()
    await second.getByRole('button', { name: 'Dejar el nombre como está' }).click()
    await expect(second.getByText('¿Llamarlo así?')).toBeHidden()

    // Taken with a tap, the catalog's name replaces it.
    await page.getByRole('button', { name: 'Elegir del catálogo el ejercicio 1' }).click()
    await picker.getByRole('searchbox').fill('peso')
    await picker.getByRole('button', { name: 'Peso muerto', exact: true }).click()
    const first = form.getByRole('group', { name: 'Ejercicio 1' })
    await expect(first.getByLabel('Nombre', { exact: true })).toHaveValue('Remo')
    await first.getByRole('button', { name: 'Usar el nombre Peso muerto' }).click()
    await expect(first.getByLabel('Nombre', { exact: true })).toHaveValue('Peso muerto')

    // An offer belongs to its exercise and its link: never shown on another that takes its place.
    await page.getByRole('button', { name: 'Elegir del catálogo el ejercicio 2' }).click()
    await picker.getByRole('searchbox').fill('curl')
    await picker.getByRole('button', { name: 'Curl de bíceps con barra', exact: true }).click()
    await expect(second.getByText('¿Llamarlo así?')).toBeVisible()
    await form.getByRole('button', { name: 'Quitar el ejercicio 2' }).click()
    await form.getByRole('button', { name: 'Añadir ejercicio' }).click()
    await picker.getByRole('searchbox').fill('plancha')
    await picker.getByRole('button', { name: 'Plancha', exact: true }).click()
    await expect(second.getByLabel('Nombre', { exact: true })).toHaveValue('Plancha')
    await expect(second.getByText('¿Llamarlo así?')).toBeHidden()
    await form.getByRole('button', { name: 'Quitar el ejercicio 2' }).click()
    await form.getByRole('button', { name: 'Guardar' }).click()

    await expect(form).toBeHidden()
    const [sent] = api.sent('PUT /api/routines/1') as { exercises: unknown[] }[]
    expect(sent?.exercises).toEqual([
      { ...row, name: 'Peso muerto', catalog_id: 'Barbell_Deadlift' },
    ])
  })

  test('keeps a linked exercise linked when it is renamed, changed or moved', async ({ page }) => {
    const linked = { ...press, catalog_id: 'Barbell_Bench_Press_-_Medium_Grip' }
    const api = await mockApi(page, {
      'GET /api/routines': [{ ...gym, exercises: [row, linked] }],
      'GET /api/exercises': catalog,
    })
    await page.goto('/deporte?v=rutinas')
    await page.getByRole('button', { name: 'Editar Fuerza A' }).click()
    const form = page.getByRole('dialog', { name: 'Editar rutina' })
    const second = form.getByRole('group', { name: 'Ejercicio 2' })
    await expect(second.locator('img:not([aria-hidden])')).toHaveAttribute(
      'src',
      '/exercises/Barbell_Bench_Press_-_Medium_Grip/1.webp',
    )
    await second.getByLabel('Nombre').fill('Press plano')
    await second.getByLabel('Series').fill('5')
    // A linked exercise asks nothing: renamed, it is still the same exercise.
    await expect(second.getByText('¿Es este?')).toBeHidden()
    await form.getByRole('button', { name: 'Subir el ejercicio 2' }).click()
    await form.getByRole('button', { name: 'Guardar' }).click()

    await expect(form).toBeHidden()
    const [sent] = api.sent('PUT /api/routines/1') as { exercises: unknown[] }[]
    expect(sent?.exercises).toEqual([
      { ...linked, name: 'Press plano', sets: 5 },
      { ...row, catalog_id: null },
    ])
  })

  test('drops a filter in one tap and finds its choice again in sight', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 })
    await mockApi(page, { 'GET /api/routines': [gym], 'GET /api/exercises': catalog })
    await page.goto('/deporte?v=rutinas')
    await page.getByRole('button', { name: 'Editar Fuerza A' }).click()
    await page.getByRole('button', { name: 'Añadir ejercicio' }).click()
    const picker = page.getByRole('dialog', { name: 'Elegir ejercicio' })
    const search = picker.getByRole('searchbox', { name: 'Buscar ejercicio' })

    // One of the last options, far along its row: chosen, the field is ready to type again.
    await picker.getByRole('button', { name: 'Músculo', exact: true }).click()
    await picker.getByRole('button', { name: 'Abductores', exact: true }).click()
    await expect(search).toBeFocused()
    // Opened again, the row shows the chosen option.
    await picker.getByRole('button', { name: 'Músculo: Abductores' }).click()
    await expect(picker.getByRole('button', { name: 'Abductores', exact: true })).toBeInViewport()
    await picker.getByRole('button', { name: 'Músculo: Abductores' }).click()

    // The ✕ in the chip drops it at once.
    const clear = picker.getByRole('button', { name: 'Quitar Abductores' })
    const box = await clear.boundingBox()
    expect(Math.min(box!.width, box!.height)).toBeGreaterThanOrEqual(40)
    await clear.click()
    await expect(picker.getByRole('button', { name: 'Músculo', exact: true })).toBeVisible()
    await expect(search).toBeFocused()
    await expect(picker.getByRole('listitem').first()).toContainText('Press de banca')
  })

  test('opens the catalog on a long name with results, nothing past the right edge', async ({
    page,
  }) => {
    const named = (name: string) => ({ ...press, name })
    await mockApi(page, {
      'GET /api/routines': [
        { ...gym, exercises: [named('Press de banca con mancuernas'), named(longest)] },
      ],
      'GET /api/exercises': catalog,
    })
    const picker = page.getByRole('dialog', { name: 'Elegir ejercicio' })
    for (const width of [375, 1280]) {
      await page.setViewportSize({ width, height: 800 })
      await page.goto('/deporte?v=rutinas')
      await page.getByRole('button', { name: 'Editar Fuerza A' }).click()
      for (const index of [1, 2]) {
        await page
          .getByRole('button', { name: `Elegir del catálogo el ejercicio ${index}` })
          .click()
        await expect(picker.getByRole('listitem').first()).toBeVisible()
        await expect(picker.getByRole('button', { name: /tal cual$/ })).toBeVisible()
        const widths = await picker.evaluate((dialog) => {
          const edge = dialog.getBoundingClientRect().right
          const past = [...dialog.querySelectorAll('li, button')].filter(
            (element) => element.getBoundingClientRect().right > edge + 0.5,
          )
          return { overflow: dialog.scrollWidth - dialog.clientWidth, past: past.length }
        })
        expect(widths, `${width} px, exercise ${index}`).toEqual({ overflow: 0, past: 0 })
        await picker.getByRole('button', { name: 'Cerrar' }).click()
      }
    }
  })

  test('keeps the catalog search within a small phone, its field always in sight', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'a phone')
    const long = { ...press, name: 'Press de banca con mancuernas y pausa' }
    await mockApi(page, {
      'GET /api/routines': [{ ...gym, exercises: [long, row] }],
      'GET /api/exercises': catalog,
    })
    const picker = page.getByRole('dialog', { name: 'Elegir ejercicio' })
    const search = picker.getByRole('searchbox', { name: 'Buscar ejercicio' })
    const results = picker.getByRole('listitem')
    /** Nothing wider than the screen, and the sheet not pushed sideways. */
    async function fits() {
      const overflow = await picker.evaluate((dialog) => ({
        dialog: dialog.scrollWidth - dialog.clientWidth,
        left: dialog.scrollLeft,
        page: document.documentElement.scrollWidth - window.innerWidth,
      }))
      expect(overflow).toEqual({ dialog: 0, left: 0, page: 0 })
    }
    /** How many results show whole on screen. */
    async function whole(height: number) {
      const boxes = await results.evaluateAll((items) =>
        items.map((item) => item.getBoundingClientRect().toJSON() as DOMRect),
      )
      return boxes.filter((box) => box.top >= 0 && box.bottom <= height).length
    }

    // 330 px is a 375×667 phone with its keyboard up.
    for (const [height, shown] of [
      [667, 5],
      [553, 4],
      [330, 2],
    ] as const) {
      await page.setViewportSize({ width: 375, height })
      await page.goto('/deporte?v=rutinas')
      await page.getByRole('button', { name: 'Editar Fuerza A' }).click()
      // Opened on a long name, then a longer one typed: nothing overflows.
      await page.getByRole('button', { name: 'Elegir del catálogo el ejercicio 1' }).click()
      await expect(search).toHaveValue(long.name)
      await fits()
      await search.fill('Press de banca con mancuernas en banco plano con pausa abajo y arriba')
      await expect(picker.getByText('Nada así en el catálogo.')).toBeVisible()
      await fits()

      // The longest filters chosen share their row without pushing it wider.
      await picker.getByRole('button', { name: 'Músculo', exact: true }).click()
      await picker.getByRole('button', { name: 'Espalda media', exact: true }).click()
      await picker.getByRole('button', { name: 'Material', exact: true }).click()
      await picker.getByRole('button', { name: 'Rodillo de espuma', exact: true }).click()
      await expect(
        picker.getByRole('button', { name: 'Material: Rodillo de espuma' }),
      ).toBeVisible()
      await fits()
      await picker.getByRole('button', { name: 'Músculo: Espalda media' }).click()
      await picker.getByRole('button', { name: 'Espalda media', exact: true }).click()
      await picker.getByRole('button', { name: 'Material: Rodillo de espuma' }).click()
      await picker.getByRole('button', { name: 'Rodillo de espuma', exact: true }).click()

      await search.fill('a')
      await expect(picker.getByRole('button', { name: longest })).toBeVisible()
      await fits()
      expect(await whole(height)).toBeGreaterThanOrEqual(shown)

      // Scrolled down the results, the field is still at the top.
      await picker.evaluate((dialog) => dialog.scrollBy(0, 400))
      await expect.poll(async () => (await search.boundingBox())?.y).toBeLessThan(20)
      await expect(search).toBeInViewport()
      await picker.getByRole('button', { name: 'Cerrar' }).click()
    }
  })

  test('creates a paused routine after the existing ones', async ({ page }) => {
    const api = await mockApi(page, { 'GET /api/routines': [gym, run] })
    await page.goto('/deporte?v=rutinas')
    await page.getByRole('button', { name: 'Nueva rutina' }).click()
    const form = page.getByRole('dialog', { name: 'Nueva rutina' })
    await form.getByLabel('Rutina').fill('Movilidad')
    await form.getByLabel('Domingo').check()
    await expect(form.getByLabel('Motivo de la pausa')).toBeHidden()
    await form.getByLabel('En pausa').check()
    await form.getByLabel('Motivo de la pausa').fill('Después de las fiestas')
    await form.getByRole('button', { name: 'Crear rutina' }).click()

    await expect(form).toBeHidden()
    expect(api.sent('POST /api/routines')).toEqual([
      {
        name: 'Movilidad',
        notes: '',
        weekdays: [7],
        target_minutes: null,
        paused: true,
        pause_note: 'Después de las fiestas',
        position: 3,
        exercises: [],
      },
    ])
  })

  test('deletes a routine after asking', async ({ page }) => {
    const api = await mockApi(page, { 'GET /api/routines': [gym] })
    await page.goto('/deporte?v=rutinas')
    await page.getByRole('button', { name: 'Editar Fuerza A' }).click()
    const form = page.getByRole('dialog', { name: 'Editar rutina' })
    await form.getByRole('button', { name: 'Eliminar' }).click()
    await form.getByRole('button', { name: 'Sí, eliminar' }).click()
    await expect(form).toBeHidden()
    expect(api.sent('DELETE /api/routines/1')).toHaveLength(1)
  })
})

// A physio's advice about the knee routine, in force today, and one about training in general.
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
  id: 41,
  title: 'Beber agua',
  body: '',
  starts_on: '2026-11-01',
  ends_on: null,
  routine_ids: [],
  for_routines: false,
  state: 'current',
}
const shoulder = {
  id: 42,
  title: 'Hombro con cuidado',
  body: '',
  starts_on: '2026-10-01',
  ends_on: '2026-10-31',
  routine_ids: [gym.id],
  for_routines: true,
  state: 'past',
}

test.describe('the guidelines', () => {
  test('shows those in force in the week, and not the past ones', async ({ page }) => {
    await mockApi(page, {
      'GET /api/routines': [gym, knee],
      'GET /api/guidelines': [noJumps, water, shoulder],
    })
    await page.goto('/deporte')
    const pinned = page.getByRole('region', { name: 'Indicaciones de la semana' })
    await expect(pinned).toContainText('Sin saltos')
    await expect(pinned).toContainText('Bici sí, carrera no.')
    await expect(pinned).toContainText('Beber agua')
    await expect(pinned).not.toContainText('Hombro con cuidado')
    // Each says which routines it is about.
    await expect(pinned).toContainText('Para Rodilla')
    await expect(pinned).toContainText('Para todo el entrenamiento')
  })

  test('shows a guideline when logging its routine, and not another one', async ({ page }) => {
    await mockApi(page, {
      'GET /api/routines': [gym, knee],
      'GET /api/guidelines': [noJumps, water],
    })
    await page.goto('/deporte')
    const kneeToday = page.getByRole('listitem').filter({ hasText: 'Rodilla' }).first()
    await kneeToday.getByRole('button', { name: 'Registrar' }).click()
    const form = page.getByRole('dialog', { name: 'Registrar entreno' })
    const notes = form.getByRole('region', { name: 'Indicaciones para este entreno' })
    await expect(notes).toContainText('Sin saltos')
    // A general one is in the week, not here.
    await expect(notes).not.toContainText('Beber agua')

    // Another routine: nothing about the knee.
    await form.getByLabel('Rutina').selectOption(String(gym.id))
    await expect(form.getByRole('region', { name: 'Indicaciones para este entreno' })).toHaveCount(
      0,
    )
    // The knee again, on a day after it ends: nothing either.
    await form.getByLabel('Rutina').selectOption(String(knee.id))
    await form.getByLabel('Día').fill('2026-12-19')
    await expect(form.getByRole('region', { name: 'Indicaciones para este entreno' })).toHaveCount(
      0,
    )
  })

  test('lists those in force and the history, without medical claims', async ({ page }) => {
    await mockApi(page, {
      'GET /api/routines': [gym, knee],
      'GET /api/guidelines': [noJumps, water, shoulder],
    })
    await page.goto('/deporte?v=indicaciones')
    const section = (name: string) =>
      page.locator('section', { has: page.getByRole('heading', { name }) })
    const current = section('Vigentes')
    await expect(current).toContainText('Sin saltos')
    await expect(current).toContainText('Desde 20 nov hasta 18 dic. Para Rodilla.')
    await expect(current).toContainText(
      'Desde 1 nov, hasta nuevo aviso. Para todo el entrenamiento.',
    )
    const history = section('Historial')
    await expect(history).toContainText('Hombro con cuidado')
    await expect(history).not.toContainText('Sin saltos')
    // It is a note to keep in view, never presented as a medical authorization or advice.
    await expect(page.locator('main')).not.toContainText(/médic|autoriza|apto|diagn/i)
  })

  test('creates one for some routines, until further notice', async ({ page }) => {
    const api = await mockApi(page, { 'GET /api/routines': [gym, knee] })
    await page.goto('/deporte?v=indicaciones')
    await page.getByRole('button', { name: 'Nueva indicación' }).click()
    const form = page.getByRole('dialog', { name: 'Nueva indicación' })
    await form.getByLabel('Título').fill('Sin saltos')
    await form.getByLabel('Texto').fill('Bici sí.')
    await form.getByLabel('Rodilla').check()
    await expect(form.getByLabel('Hasta nuevo aviso')).toBeChecked()
    await form.getByRole('button', { name: 'Crear indicación' }).click()
    await expect(form).toBeHidden()
    expect(api.sent('POST /api/guidelines')).toEqual([
      {
        title: 'Sin saltos',
        body: 'Bici sí.',
        starts_on: TODAY,
        ends_on: null,
        routine_ids: [knee.id],
      },
    ])
  })

  test('edits its end date and deletes it', async ({ page }) => {
    const api = await mockApi(page, {
      'GET /api/routines': [gym, knee],
      'GET /api/guidelines': [water],
    })
    await page.goto('/deporte?v=indicaciones')
    await page.getByRole('button', { name: 'Editar Beber agua' }).click()
    let form = page.getByRole('dialog', { name: 'Editar indicación' })
    await form.getByLabel('Hasta nuevo aviso').uncheck()
    await form.getByLabel('Hasta', { exact: true }).fill('2026-12-31')
    await form.getByLabel('Fuerza A').check()
    await form.getByRole('button', { name: 'Guardar' }).click()
    await expect(form).toBeHidden()
    expect(api.sent('PUT /api/guidelines/41')).toEqual([
      {
        title: 'Beber agua',
        body: '',
        starts_on: '2026-11-01',
        ends_on: '2026-12-31',
        routine_ids: [gym.id],
      },
    ])

    await page.getByRole('button', { name: 'Editar Beber agua' }).click()
    form = page.getByRole('dialog', { name: 'Editar indicación' })
    await form.getByRole('button', { name: 'Eliminar' }).click()
    await form.getByRole('button', { name: 'Sí, eliminar' }).click()
    await expect(form).toBeHidden()
    expect(api.sent('DELETE /api/guidelines/41')).toHaveLength(1)
  })

  test('says what goes there when there are none', async ({ page }) => {
    await mockApi(page)
    await page.goto('/deporte?v=indicaciones')
    await expect(page.getByText('Todavía no tienes indicaciones.')).toBeVisible()
  })
})

test.describe('the body', () => {
  const measurements = [
    { day: '2026-10-05', weight_kg: 73.9, waist_cm: null, note: '' },
    { day: '2026-10-19', weight_kg: 73.5, waist_cm: 85, note: 'Después de las vacaciones' },
    { day: '2026-11-23', weight_kg: 73.1, waist_cm: null, note: '' },
  ]

  test('shows the latest weight, how it moved and the target', async ({ page }) => {
    await mockApi(page, { 'GET /api/measurements': measurements })
    // The link of the home screen.
    await page.goto('/deporte?v=cuerpo')
    await expect(page.getByRole('tab', { name: 'Cuerpo' })).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByText('73,1 kg', { exact: true }).first()).toBeVisible()
    await expect(page.getByText('0,8 kg menos que el 5 oct')).toBeVisible()
    await expect(page.getByText('A 5,1 kg de tu objetivo de 68 kg')).toBeVisible()
    await expect(page.getByRole('img', { name: 'Peso en kilos: de 73,9 a 73,1' })).toBeVisible()
    // Newest first.
    const rows = page.getByRole('button').filter({ hasText: ' kg' })
    await expect(rows).toContainText(['23 nov', '19 oct', '5 oct'])
    await expect(rows.nth(1)).toContainText('73,5 kg, cintura 85 cm')
    await expect(rows.nth(1)).toContainText('Después de las vacaciones')
  })

  test('notes down the weight of today', async ({ page }) => {
    const api = await mockApi(page, { 'GET /api/measurements': measurements })
    await page.goto('/deporte?v=cuerpo')
    await page.getByRole('button', { name: 'Anotar peso' }).click()
    const form = page.getByRole('dialog', { name: 'Anotar peso' })
    await form.getByLabel('Peso (kg)').fill('72,5')
    await form.getByRole('button', { name: 'Guardar' }).click()
    await expect(form).toBeHidden()
    expect(api.sent(`PUT /api/measurements/${TODAY}`)).toEqual([
      { weight_kg: 72.5, waist_cm: null, note: '' },
    ])
  })

  test('opens a measurement to correct it', async ({ page }) => {
    const api = await mockApi(page, { 'GET /api/measurements': measurements })
    await page.goto('/deporte?v=cuerpo')
    await page.getByRole('button', { name: /19 oct/ }).click()
    const form = page.getByRole('dialog', { name: 'Editar medición' })
    await expect(form.getByLabel('Peso (kg)')).toHaveValue('73,5')
    await form.getByLabel('Cintura').fill('84,5')
    await form.getByRole('button', { name: 'Guardar' }).click()
    await expect(form).toBeHidden()
    expect(api.sent('PUT /api/measurements/2026-10-19')).toEqual([
      { weight_kg: 73.5, waist_cm: 84.5, note: 'Después de las vacaciones' },
    ])
  })

  test('says so when there is nothing yet', async ({ page }) => {
    await mockApi(page)
    await page.goto('/deporte?v=cuerpo')
    await expect(page.getByText('Todavía no has anotado tu peso.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Anotar peso' })).toBeVisible()
  })
})

/** The guided workout's progress: a segment per exercise, and the sets in words. */
const progressOf = (screen: Locator) => screen.getByRole('progressbar', { name: 'Progreso' })

test.describe('the guided workout', () => {
  const kneeWithExercises = {
    ...knee,
    exercises: [{ name: 'Puente', sets: 2, reps: '15', load: '', rest_seconds: 30, notes: '' }],
  }
  const later = (seconds: number) => new Date(NOW.getTime() + seconds * 1000)

  /** Records what the page asks of the device: vibration, sound and keeping the screen on. */
  async function recordDevice(page: Page) {
    // A string, not a function: these files are checked without the browser's types.
    await page.addInitScript(`
      window.__device = { vibrations: [], tones: 0, wakeLocks: [] }
      navigator.vibrate = (pattern) => { window.__device.vibrations.push(pattern); return true }
      Object.defineProperty(navigator, 'wakeLock', {
        configurable: true,
        value: {
          request: async (type) => {
            window.__device.wakeLocks.push(type)
            return { release: async () => undefined }
          },
        },
      })
      const Real = window.AudioContext
      window.AudioContext = class extends Real {
        createOscillator() {
          const tone = super.createOscillator()
          const start = tone.start.bind(tone)
          tone.start = (...args) => { window.__device.tones += 1; return start(...args) }
          return tone
        }
      }
    `)
  }
  const device = (page: Page) =>
    page.evaluate<{ vibrations: unknown[]; tones: number; wakeLocks: string[] }>('window.__device')

  /** Moves the clock and tells the page it is back in view, as a phone that slept would. */
  async function wake(page: Page, at: Date) {
    await page.clock.setFixedTime(at)
    await page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
  }

  test('shows one exercise at a time, its sets and the next one', async ({ page }) => {
    await mockApi(page, { 'GET /api/routines': [gym] })
    await page.goto('/deporte?v=rutinas')
    await page.getByText('Fuerza A').click()
    await page.getByRole('button', { name: 'Empezar' }).click()

    const screen = page.getByRole('dialog', { name: 'Entreno: Fuerza A' })
    await expect(screen.getByRole('heading', { name: 'Press banca' })).toBeVisible()
    await expect(screen.getByText('4 × 8-10')).toBeVisible()
    // The planned load is in the rows, not repeated above them.
    await expect(screen.getByLabel('Kg, serie 1', { exact: true })).toHaveValue('40')
    // The note is on the exercise's card, not on the screen.
    await expect(screen.getByText('Bajar despacio')).toHaveCount(0)
    await expect(progressOf(screen)).toHaveAttribute(
      'aria-valuetext',
      /Ejercicio 1 de 2, 0 de 7 series$/,
    )
    // The whole screen, not a sheet.
    const box = await screen.boundingBox()
    expect(box?.height).toBe(page.viewportSize()?.height)

    await screen.getByRole('button', { name: 'Marcar serie 1' }).click()
    await expect(screen.getByRole('button', { name: 'Serie 1', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(screen.getByRole('button', { name: 'Serie 2', exact: true })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    await expect(progressOf(screen)).toHaveAttribute(
      'aria-valuetext',
      /Ejercicio 1 de 2, 1 de 7 series$/,
    )

    await screen.getByRole('button', { name: 'Siguiente' }).click()
    await expect(screen.getByRole('heading', { name: 'Remo' })).toBeVisible()
    await expect(screen.getByText('3 × 12')).toBeVisible()
    await expect(screen.getByRole('button', { name: 'Terminar' })).toBeVisible()
    await screen.getByRole('button', { name: 'Anterior' }).click()
    await expect(screen.getByRole('button', { name: 'Serie 1', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  test('counts the rest by the clock and rings when it is over', async ({ page }) => {
    await recordDevice(page)
    await mockApi(page, { 'GET /api/routines': [gym] })
    await page.goto('/deporte?entreno=1')
    const screen = page.getByRole('dialog', { name: 'Entreno: Fuerza A' })
    await screen.getByRole('button', { name: 'Marcar serie 1' }).click()
    await expect(screen.getByRole('timer', { name: 'Descanso: quedan 1:30' })).toBeVisible()

    // A minute in the background, then back: the time that passed counts.
    await wake(page, later(65))
    await expect(screen.getByRole('timer', { name: 'Descanso: quedan 0:25' })).toBeVisible()
    expect((await device(page)).vibrations).toEqual([])

    await wake(page, later(91))
    await expect(screen.getByRole('alert')).toHaveText('Descanso terminado')
    await expect(screen.getByRole('timer')).toHaveCount(0)
    const asked = await device(page)
    expect(asked.vibrations).toHaveLength(1)
    expect(asked.tones).toBeGreaterThan(0)
    expect(asked.wakeLocks).toContain('screen')
  })

  test('works the same where there is no vibration, sound or wake lock', async ({ page }) => {
    await page.addInitScript(`
      delete Navigator.prototype.vibrate
      delete Navigator.prototype.wakeLock
      delete window.AudioContext
    `)
    await mockApi(page, { 'GET /api/routines': [gym] })
    await page.goto('/deporte?entreno=1')
    const screen = page.getByRole('dialog', { name: 'Entreno: Fuerza A' })
    await screen.getByRole('button', { name: 'Marcar serie 1' }).click()
    await expect(screen.getByRole('timer', { name: 'Descanso: quedan 1:30' })).toBeVisible()
    await wake(page, later(91))
    await expect(screen.getByRole('alert')).toHaveText('Descanso terminado')
    await screen.getByRole('button', { name: 'Marcar serie 2' }).click()
    await expect(progressOf(screen)).toHaveAttribute('aria-valuetext', /2 de 7 series$/)
  })

  test('keeps the sets done after a reload and after leaving', async ({ page }) => {
    await mockApi(page, { 'GET /api/routines': [gym] })
    await page.goto('/deporte?v=rutinas')
    await page.getByText('Fuerza A').click()
    await page.getByRole('button', { name: 'Empezar' }).click()
    let screen = page.getByRole('dialog', { name: 'Entreno: Fuerza A' })
    await screen.getByRole('button', { name: 'Serie 2', exact: true }).click()
    await screen.getByRole('button', { name: 'Siguiente' }).click()

    await page.reload()
    screen = page.getByRole('dialog', { name: 'Entreno: Fuerza A' })
    await expect(screen.getByRole('heading', { name: 'Remo' })).toBeVisible()
    await expect(progressOf(screen)).toHaveAttribute('aria-valuetext', /2 de 7 series$/)

    await screen.getByRole('button', { name: 'Salir' }).click()
    await expect(screen).toBeHidden()
    await page.getByText('Fuerza A').click()
    await page.getByRole('button', { name: 'Seguir' }).click()
    await expect(progressOf(screen)).toHaveAttribute('aria-valuetext', /2 de 7 series$/)
    await screen.getByRole('button', { name: 'Anterior' }).click()
    for (const number of [1, 2]) {
      await expect(
        screen.getByRole('button', { name: `Serie ${number}`, exact: true }),
      ).toHaveAttribute('aria-pressed', 'true')
    }
  })

  /** Ticks every set of the gym routine and finishes 47 min 10 s after it started. */
  async function doTheGym(page: Page) {
    await page.goto('/deporte?entreno=1')
    const screen = page.getByRole('dialog', { name: 'Entreno: Fuerza A' })
    await screen.getByRole('button', { name: 'Serie 4', exact: true }).click()
    await screen.getByRole('button', { name: 'Siguiente' }).click()
    await screen.getByRole('button', { name: 'Serie 3', exact: true }).click()
    await page.clock.setFixedTime(later(47 * 60 + 10))
    await screen.getByRole('button', { name: 'Terminar' }).click()
    return screen
  }

  // Started at 10:00 and ended at 10:47:10, Madrid time (the browser's and the profile's).
  const STARTED = '2026-11-30T09:00:00.000Z'
  const ENDED = '2026-11-30T09:47:10.000Z'

  test('saves the workout in one tap, with its times, from a summary', async ({ page }) => {
    const api = await mockApi(page, { 'GET /api/routines': [gym] })
    const screen = await doTheGym(page)

    const summary = screen.getByRole('region', { name: 'Resumen del entreno' })
    await expect(summary.getByRole('definition')).toHaveText([
      '47 min',
      '10:00 – 10:47',
      '7/7',
      // 4 × 8 × 40 kg: the row has no load.
      '1280 kg',
    ])
    // The details are folded away: nothing to fill in.
    await expect(summary.getByRole('radio')).toHaveCount(0)
    await screen.getByRole('button', { name: 'Guardar entreno' }).click()

    await expect(screen).toBeHidden()
    expect(api.sent('POST /api/workouts')).toEqual([
      {
        routine_id: gym.id,
        title: 'Fuerza A',
        day: TODAY,
        status: 'done',
        minutes: 47,
        started_at: STARTED,
        ended_at: ENDED,
        effort: null,
        pain: null,
        notes: '',
        // The sets ticked, with what the plan says: there is no last session.
        sets: [
          ...Array.from({ length: 4 }, () => ({ exercise: 'Press banca', reps: 8, load_kg: 40 })),
          ...Array.from({ length: 3 }, () => ({ exercise: 'Remo', reps: 12, load_kg: null })),
        ],
      },
    ])
    // Saved: the next time starts from scratch.
    await page.goto('/deporte?v=rutinas')
    await page.getByText('Fuerza A').click()
    await expect(page.getByRole('button', { name: 'Empezar' })).toBeVisible()
  })

  test('adds effort, pain, the result and a note only if asked', async ({ page }) => {
    const api = await mockApi(page, { 'GET /api/routines': [gym] })
    const screen = await doTheGym(page)
    await screen.getByRole('button', { name: 'Añadir detalles' }).click()
    await screen.getByRole('group', { name: 'Esfuerzo' }).getByRole('radio', { name: '8' }).click()
    const pain = screen.getByRole('group', { name: 'Dolor' })
    await pain.getByRole('radio', { name: '3' }).click()
    await expect(pain.getByRole('radio', { name: '3' })).toBeChecked()
    // Another tap on the chosen number leaves it empty; then a different one.
    await pain.getByRole('radio', { name: '3' }).click()
    await pain.getByRole('radio', { name: '2' }).click()
    await screen.getByRole('radio', { name: 'Adaptado' }).click()
    await screen.getByLabel('Nota').fill('Hombro algo cargado')
    await screen.getByRole('button', { name: 'Guardar entreno' }).click()

    await expect(screen).toBeHidden()
    expect(api.sent('POST /api/workouts')).toMatchObject([
      { effort: 8, pain: 2, status: 'adapted', notes: 'Hombro algo cargado' },
    ])
  })

  test('keeps the workout on the device when saving fails, to try again', async ({ page }) => {
    const api = await mockApi(page, { 'GET /api/routines': [gym] })
    let refuse = true
    await page.route('**/api/workouts', (route) =>
      refuse && route.request().method() === 'POST'
        ? route.fulfill({ status: 503, json: { detail: 'Unavailable' } })
        : route.fallback(),
    )
    const screen = await doTheGym(page)
    // The details chosen before the failure are not lost with it.
    await screen.getByRole('button', { name: 'Añadir detalles' }).click()
    await screen.getByRole('group', { name: 'Esfuerzo' }).getByRole('radio', { name: '7' }).click()
    await screen.getByLabel('Nota').fill('Sin cobertura')
    await screen.getByRole('button', { name: 'Guardar entreno' }).click()
    await expect(screen.getByRole('alert')).toHaveText(
      'No se ha guardado. Sigue en este dispositivo.',
    )
    await expect(screen.getByRole('button', { name: 'Reintentar' })).toBeVisible()

    // Leaving and coming back goes straight to the summary.
    await screen.getByRole('button', { name: 'Salir' }).click()
    await expect(screen).toBeHidden()
    await page.goto('/deporte?v=rutinas')
    await page.getByText('Fuerza A').click()
    await page.getByRole('button', { name: 'Seguir' }).click()
    await expect(screen.getByRole('heading', { name: 'Entreno terminado' })).toBeVisible()

    await expect(
      screen.getByRole('group', { name: 'Esfuerzo' }).getByRole('radio', { name: '7' }),
    ).toBeChecked()
    await expect(screen.getByLabel('Nota')).toHaveValue('Sin cobertura')

    refuse = false
    await screen.getByRole('button', { name: 'Guardar entreno' }).click()
    await expect(screen).toBeHidden()
    await expect(page.getByText('Entreno guardado')).toBeVisible()
    expect(api.sent('POST /api/workouts')).toMatchObject([
      { started_at: STARTED, ended_at: ENDED, minutes: 47, effort: 7, notes: 'Sin cobertura' },
    ])
  })

  test('keeps the details when going back to the workout and finishing again', async ({ page }) => {
    const api = await mockApi(page, { 'GET /api/routines': [gym] })
    const screen = await doTheGym(page)
    await screen.getByRole('button', { name: 'Añadir detalles' }).click()
    await screen.getByRole('group', { name: 'Dolor' }).getByRole('radio', { name: '4' }).click()
    await screen.getByRole('radio', { name: 'Adaptado' }).click()
    await screen.getByRole('button', { name: 'Volver al entreno' }).click()
    await screen.getByRole('button', { name: 'Terminar' }).click()
    await screen.getByRole('button', { name: 'Guardar entreno' }).click()
    await expect(screen).toBeHidden()
    expect(api.sent('POST /api/workouts')).toMatchObject([{ pain: 4, status: 'adapted' }])
  })

  test('does not save twice a workout whose answer was lost', async ({ page }) => {
    const api = await mockApi(page, { 'GET /api/routines': [gym] })
    let posts = 0
    // The first save reaches the server, but its answer never comes back.
    await page.route('**/api/workouts', async (route) => {
      if (route.request().method() !== 'POST') return route.fallback()
      posts += 1
      const saved = { id: 70, ...(route.request().postDataJSON() as object) }
      api.answer('GET /api/workouts', [saved])
      return route.abort('connectionreset')
    })
    const screen = await doTheGym(page)
    await screen.getByRole('button', { name: 'Guardar entreno' }).click()
    await screen.getByRole('button', { name: 'Reintentar' }).click()
    await expect(screen).toBeHidden()
    await expect(page.getByText('Entreno guardado')).toBeVisible()
    expect(posts).toBe(1)
  })

  /**
   * A server whose first save gets through but whose answer is lost, as in a gym with poor
   * coverage. It counts the saves, keeps what was saved for the reads, and can refuse reads.
   */
  async function lossyServer(page: Page, api: Awaited<ReturnType<typeof mockApi>>) {
    const server = { posts: 0, refuseReads: false }
    await page.route('**/api/workouts?*', (route) =>
      server.refuseReads ? route.abort('connectionreset') : route.fallback(),
    )
    await page.route('**/api/workouts', async (route) => {
      if (route.request().method() !== 'POST') return route.fallback()
      server.posts += 1
      api.answer('GET /api/workouts', [{ id: 70, ...(route.request().postDataJSON() as object) }])
      return route.abort('connectionreset')
    })
    return server
  }

  for (const [path, againFrom] of [
    ['leaving and coming back', 'leave'],
    ['going back to the workout', 'back'],
    ['a reload', 'reload'],
  ] as const) {
    test(`does not save twice after a lost answer and ${path}`, async ({ page }) => {
      const api = await mockApi(page, { 'GET /api/routines': [gym] })
      const server = await lossyServer(page, api)
      let screen = await doTheGym(page)
      await screen.getByRole('button', { name: 'Guardar entreno' }).click()
      await expect(screen.getByRole('alert')).toBeVisible()

      if (againFrom === 'leave') {
        await screen.getByRole('button', { name: 'Salir' }).click()
        await page.goto('/deporte?v=rutinas')
        await page.getByText('Fuerza A').click()
        await page.getByRole('button', { name: 'Seguir' }).click()
      } else if (againFrom === 'back') {
        await screen.getByRole('button', { name: 'Volver al entreno' }).click()
        await screen.getByRole('button', { name: 'Terminar' }).click()
      } else {
        await page.reload()
        screen = page.getByRole('dialog', { name: 'Entreno: Fuerza A' })
      }
      await screen.getByRole('button', { name: /Guardar entreno|Reintentar/ }).click()
      await expect(screen).toBeHidden()
      expect(server.posts).toBe(1)
      // What is on screen now replaces the copy that got through.
      expect(api.sent('PUT /api/workouts/70')).toMatchObject([
        { started_at: STARTED, ended_at: ENDED, minutes: 47 },
      ])
    })
  }

  test('does not send again when it cannot tell whether the first save got there', async ({
    page,
  }) => {
    const api = await mockApi(page, { 'GET /api/routines': [gym] })
    const server = await lossyServer(page, api)
    const screen = await doTheGym(page)
    await screen.getByRole('button', { name: 'Guardar entreno' }).click()
    await expect(screen.getByRole('alert')).toBeVisible()
    server.refuseReads = true
    await screen.getByRole('button', { name: 'Reintentar' }).click()
    await expect(screen.getByRole('alert')).toHaveText(/No se ha guardado/)
    await expect(screen.getByRole('button', { name: 'Reintentar' })).toBeEnabled()
    expect(server.posts).toBe(1)
    expect(api.sent('PUT /api/workouts/*')).toEqual([])
  })

  test('saves the details added after a failure into the copy that got there', async ({ page }) => {
    const api = await mockApi(page, { 'GET /api/routines': [gym] })
    await lossyServer(page, api)
    const screen = await doTheGym(page)
    await screen.getByRole('button', { name: 'Guardar entreno' }).click()
    await expect(screen.getByRole('alert')).toBeVisible()
    await screen.getByRole('button', { name: 'Añadir detalles' }).click()
    await screen.getByRole('group', { name: 'Dolor' }).getByRole('radio', { name: '2' }).click()
    await screen.getByLabel('Nota').fill('Rodilla bien')
    await screen.getByRole('button', { name: 'Reintentar' }).click()
    await expect(screen).toBeHidden()
    expect(api.sent('PUT /api/workouts/70')).toMatchObject([{ pain: 2, notes: 'Rodilla bien' }])
  })

  test('says it is saving and holds the other buttons meanwhile', async ({ page }) => {
    await mockApi(page, { 'GET /api/routines': [gym] })
    let answer = () => {}
    await page.route('**/api/workouts', async (route) => {
      if (route.request().method() !== 'POST') return route.fallback()
      await new Promise<void>((resolve) => (answer = resolve))
      return route.fallback()
    })
    const screen = await doTheGym(page)
    await screen.getByRole('button', { name: 'Guardar entreno' }).click()
    await expect(screen.getByRole('button', { name: 'Guardando…' })).toBeDisabled()
    await expect(screen.getByRole('button', { name: 'Volver al entreno' })).toBeDisabled()
    await expect(screen.getByRole('button', { name: 'Descartar' })).toBeDisabled()
    answer()
    await expect(screen).toBeHidden()
  })

  test('says once that it was not saved, without a connection', async ({ page }) => {
    const api = await mockApi(page, { 'GET /api/routines': [gym] })
    const screen = await doTheGym(page)
    await api.offline(true)
    await screen.getByRole('button', { name: 'Guardar entreno' }).click()
    await expect(screen.getByRole('alert')).toHaveText(/No se ha guardado/)
    // Only the summary's own notice: no toast saying the same at the bottom.
    await page.waitForTimeout(500)
    const toast = await page.locator('[aria-live="polite"]').textContent()
    expect(toast).not.toContain('guardado')
  })

  test('does not offer to save an empty workout first', async ({ page }) => {
    const api = await mockApi(page, { 'GET /api/routines': [gym] })
    await page.goto('/deporte?entreno=1')
    const screen = page.getByRole('dialog', { name: 'Entreno: Fuerza A' })
    await screen.getByRole('button', { name: 'Siguiente' }).click()
    await screen.getByRole('button', { name: 'Terminar' }).click()
    await expect(screen.getByRole('heading', { name: 'Sin series marcadas' })).toBeVisible()
    // The big button goes back; saving is still there, as a second choice.
    const actions = screen.getByRole('group', { name: 'Acciones' }).getByRole('button')
    await expect(actions.first()).toHaveText('Volver al entreno')
    await expect(screen.getByRole('button', { name: 'Guardar entreno' })).toBeVisible()
    await actions.first().click()
    await expect(screen.getByRole('button', { name: 'Marcar serie 1' })).toBeVisible()
    expect(api.sent('POST /api/workouts')).toEqual([])
  })

  test('reads well for a workout of a few seconds', async ({ page }) => {
    await mockApi(page, { 'GET /api/routines': [gym] })
    await page.goto('/deporte?entreno=1')
    const screen = page.getByRole('dialog', { name: 'Entreno: Fuerza A' })
    await screen.getByRole('button', { name: 'Marcar serie 1' }).click()
    await page.clock.setFixedTime(later(20))
    await screen.getByRole('button', { name: 'Siguiente' }).click()
    await screen.getByRole('button', { name: 'Terminar' }).click()
    await expect(screen.getByRole('definition')).toHaveText(['<1 min', '10:00', '1/7', '320 kg'])
    // The header does not repeat the sets the summary shows.
    await expect(progressOf(screen)).toHaveCount(0)
  })

  test('saves loads left half typed and zeros as nothing, never blocking', async ({ page }) => {
    const api = await mockApi(page, { 'GET /api/routines': [{ ...gym, exercises: [press] }] })
    await page.goto('/deporte?entreno=1')
    const screen = page.getByRole('dialog', { name: 'Entreno: Fuerza A' })
    // Once the defaults are in: typing before they come is another matter.
    await expect(screen.getByLabel('Kg, serie 1', { exact: true })).toHaveValue('40')
    await screen.getByLabel('Kg, serie 1', { exact: true }).fill('22,')
    await screen.getByLabel('Kg, serie 2', { exact: true }).fill(',')
    await screen.getByLabel('Repeticiones, serie 3', { exact: true }).fill('0')
    await screen.getByLabel('Kg, serie 4', { exact: true }).fill('0')
    await screen.getByRole('button', { name: 'Serie 4', exact: true }).click()
    await screen.getByRole('button', { name: 'Terminar' }).click()
    await screen.getByRole('button', { name: 'Guardar entreno' }).click()

    await expect(screen).toBeHidden()
    const [sent] = api.sent('POST /api/workouts') as { sets: unknown }[]
    expect(sent?.sets).toEqual([
      { exercise: 'Press banca', reps: 8, load_kg: 22 },
      { exercise: 'Press banca', reps: 8, load_kg: null },
      // A load typed goes to the sets after it: the third kept the second's ",".
      { exercise: 'Press banca', reps: null, load_kg: null },
      { exercise: 'Press banca', reps: 8, load_kg: null },
    ])
  })

  test('keeps two routines of the same day apart', async ({ page }) => {
    const api = await mockApi(page, { 'GET /api/routines': [gym, kneeWithExercises] })
    await page.goto('/deporte')
    const gymRow = page.getByRole('listitem').filter({ hasText: 'Fuerza A' }).first()
    const kneeRow = page.getByRole('listitem').filter({ hasText: 'Rodilla' }).first()

    await gymRow.getByRole('button', { name: 'Empezar' }).click()
    const gymScreen = page.getByRole('dialog', { name: 'Entreno: Fuerza A' })
    await gymScreen.getByRole('button', { name: 'Marcar serie 1' }).click()
    await gymScreen.getByRole('button', { name: 'Salir' }).click()
    await expect(gymRow.getByRole('button', { name: 'Seguir' })).toBeVisible()

    // The knee routine starts fresh, and finishing it logs only it.
    await kneeRow.getByRole('button', { name: 'Empezar' }).click()
    const kneeScreen = page.getByRole('dialog', { name: 'Entreno: Rodilla' })
    await expect(progressOf(kneeScreen)).toHaveAttribute('aria-valuetext', /0 de 2 series$/)
    await kneeScreen.getByRole('button', { name: 'Serie 2', exact: true }).click()
    await kneeScreen.getByRole('button', { name: 'Terminar' }).click()
    await kneeScreen.getByRole('button', { name: 'Guardar entreno' }).click()
    await expect(kneeScreen).toBeHidden()
    expect(api.sent('POST /api/workouts')).toEqual([
      expect.objectContaining({ routine_id: kneeWithExercises.id, title: 'Rodilla' }),
    ])

    await gymRow.getByRole('button', { name: 'Seguir' }).click()
    await expect(progressOf(gymScreen)).toHaveAttribute('aria-valuetext', /1 de 7 series$/)
  })

  test('fills each set with the last session, or the plan, or nothing', async ({ page }) => {
    const plank = { name: 'Plancha', sets: 1, reps: '30 s', load: '', rest_seconds: 0, notes: '' }
    await mockApi(page, {
      'GET /api/routines': [{ ...gym, exercises: [press, row, plank] }],
      'GET /api/routines/1/progress': [
        ...gymProgress,
        { exercise: 'Plancha', last: null, history: [] },
      ],
    })
    await page.goto('/deporte?entreno=1')
    const screen = page.getByRole('dialog', { name: 'Entreno: Fuerza A' })

    // With history: the last session, set by set (its last set again for the fourth).
    // The plan as a number; the last time is on the exercise's card.
    await expect(screen.getByText('4 × 8-10')).toBeVisible()
    await expect(screen.getByText(/Última vez/)).toHaveCount(0)
    const reps = screen.getByLabel(/^Repeticiones, serie/)
    const loads = screen.getByLabel(/^Kg, serie/)
    await expect(reps).toHaveCount(4)
    for (const [index, value] of ['10', '9', '9', '9'].entries()) {
      await expect(reps.nth(index)).toHaveValue(value)
    }
    for (const [index, value] of ['37,5', '35', '35', '35'].entries()) {
      await expect(loads.nth(index)).toHaveValue(value)
    }
    await expect(screen.getByText('Mejor marca')).toHaveCount(0)

    // Without history: the plan, where it is a number.
    await screen.getByRole('button', { name: 'Siguiente' }).click()
    await expect(screen.getByText(/Última vez/)).toHaveCount(0)
    await expect(screen.getByLabel('Repeticiones, serie 1', { exact: true })).toHaveValue('12')
    await expect(screen.getByLabel('Kg, serie 1', { exact: true })).toHaveValue('')

    // Without either: nothing, and no boxes until they are asked for.
    await screen.getByRole('button', { name: 'Siguiente' }).click()
    await expect(screen.getByRole('textbox')).toHaveCount(0)
    await screen.getByRole('button', { name: 'Anotar repeticiones y kilos' }).click()
    await expect(screen.getByLabel('Repeticiones, serie 1', { exact: true })).toHaveValue('')
    await expect(screen.getByLabel('Kg, serie 1', { exact: true })).toHaveValue('')
  })

  test('logs the sets ticked with what they showed, without touching a number', async ({
    page,
  }) => {
    const api = await mockApi(page, {
      'GET /api/routines': [gym],
      'GET /api/routines/1/progress': gymProgress,
    })
    await page.goto('/deporte?entreno=1')
    const screen = page.getByRole('dialog', { name: 'Entreno: Fuerza A' })
    await expect(screen.getByLabel('Kg, serie 1', { exact: true })).toHaveValue('37,5')
    for (const number of [1, 2, 3, 4]) {
      await screen.getByRole('button', { name: `Marcar serie ${number}` }).click()
    }
    await screen.getByRole('button', { name: 'Siguiente' }).click()
    for (const number of [1, 2, 3]) {
      await screen.getByRole('button', { name: `Marcar serie ${number}` }).click()
    }
    await screen.getByRole('button', { name: 'Terminar' }).click()
    // 10 × 37,5 + 3 × 9 × 35.
    await expect(screen.getByRole('definition').filter({ hasText: 'kg' })).toHaveText('1320 kg')
    await screen.getByRole('button', { name: 'Guardar entreno' }).click()

    await expect(screen).toBeHidden()
    const [sent] = api.sent('POST /api/workouts') as { sets: unknown; status: string }[]
    expect(sent?.status).toBe('done')
    expect(sent?.sets).toEqual([
      { exercise: 'Press banca', reps: 10, load_kg: 37.5 },
      { exercise: 'Press banca', reps: 9, load_kg: 35 },
      { exercise: 'Press banca', reps: 9, load_kg: 35 },
      { exercise: 'Press banca', reps: 9, load_kg: 35 },
      { exercise: 'Remo', reps: 12, load_kg: null },
      { exercise: 'Remo', reps: 12, load_kg: null },
      { exercise: 'Remo', reps: 12, load_kg: null },
    ])
  })

  test('takes a new load to the sets after it that are not ticked', async ({ page }) => {
    const api = await mockApi(page, {
      'GET /api/routines': [{ ...gym, exercises: [press] }],
      'GET /api/routines/1/progress': [gymProgress[0]],
    })
    await page.goto('/deporte?entreno=1')
    const screen = page.getByRole('dialog', { name: 'Entreno: Fuerza A' })
    await expect(screen.getByLabel('Kg, serie 1', { exact: true })).toHaveValue('37,5')

    await screen.getByRole('button', { name: 'Sumar 2,5 kg, serie 1' }).click()
    const loads = screen.getByLabel(/^Kg, serie/)
    for (const index of [0, 1, 2, 3]) await expect(loads.nth(index)).toHaveValue('40')
    // Above the heaviest load in the history.
    await expect(screen.getByText('Mejor marca')).toHaveCount(4)

    // One rep less, and a load typed with a comma, only where they are changed.
    await screen.getByRole('button', { name: 'Restar una repetición, serie 1' }).click()
    await expect(screen.getByLabel('Repeticiones, serie 1', { exact: true })).toHaveValue('9')
    await screen.getByRole('button', { name: 'Marcar serie 1' }).click()
    await screen.getByLabel('Kg, serie 3', { exact: true }).fill('42,5')
    await expect(loads.nth(1)).toHaveValue('40')
    await expect(loads.nth(3)).toHaveValue('42,5')

    // One more than planned, like the one before it.
    await screen.getByRole('button', { name: 'Añadir serie' }).click()
    await expect(screen.getByLabel('Kg, serie 5', { exact: true })).toHaveValue('42,5')
    await expect(progressOf(screen)).toHaveAttribute('aria-valuetext', /1 de 5 series$/)
    for (const number of [2, 3, 4, 5]) {
      await screen.getByRole('button', { name: `Marcar serie ${number}` }).click()
    }
    await screen.getByRole('button', { name: 'Terminar' }).click()
    await screen.getByRole('button', { name: 'Guardar entreno' }).click()

    await expect(screen).toBeHidden()
    const [sent] = api.sent('POST /api/workouts') as { sets: unknown }[]
    expect(sent?.sets).toEqual([
      { exercise: 'Press banca', reps: 9, load_kg: 40 },
      { exercise: 'Press banca', reps: 9, load_kg: 40 },
      { exercise: 'Press banca', reps: 9, load_kg: 42.5 },
      { exercise: 'Press banca', reps: 9, load_kg: 42.5 },
      { exercise: 'Press banca', reps: 9, load_kg: 42.5 },
    ])
  })

  test('logs a set without reps or load as empty, not zero', async ({ page }) => {
    const plank = { name: 'Plancha', sets: 1, reps: '30 s', load: '', rest_seconds: 0, notes: '' }
    const api = await mockApi(page, { 'GET /api/routines': [{ ...gym, exercises: [plank] }] })
    await page.goto('/deporte?entreno=1')
    const screen = page.getByRole('dialog', { name: 'Entreno: Fuerza A' })
    await screen.getByRole('button', { name: 'Marcar serie 1' }).click()
    await screen.getByRole('button', { name: 'Terminar' }).click()
    await screen.getByRole('button', { name: 'Guardar entreno' }).click()

    await expect(screen).toBeHidden()
    const [sent] = api.sent('POST /api/workouts') as { sets: unknown }[]
    expect(sent?.sets).toEqual([{ exercise: 'Plancha', reps: null, load_kg: null }])
  })

  test('keeps the numbers of the sets ticked after a reload', async ({ page }) => {
    await mockApi(page, {
      'GET /api/routines': [gym],
      'GET /api/routines/1/progress': gymProgress,
    })
    await page.goto('/deporte?entreno=1')
    let screen = page.getByRole('dialog', { name: 'Entreno: Fuerza A' })
    await screen.getByLabel('Repeticiones, serie 1', { exact: true }).fill('7')
    await screen.getByRole('button', { name: 'Sumar 2,5 kg, serie 1' }).click()
    await screen.getByRole('button', { name: 'Marcar serie 1' }).click()
    await screen.getByRole('button', { name: 'Marcar serie 2' }).click()

    await page.reload()
    screen = page.getByRole('dialog', { name: 'Entreno: Fuerza A' })
    await expect(progressOf(screen)).toHaveAttribute('aria-valuetext', /2 de 7 series$/)
    await expect(screen.getByLabel('Repeticiones, serie 1', { exact: true })).toHaveValue('7')
    await expect(screen.getByLabel('Kg, serie 1', { exact: true })).toHaveValue('40')
    await expect(screen.getByLabel('Repeticiones, serie 2', { exact: true })).toHaveValue('9')
    await expect(screen.getByLabel('Kg, serie 2', { exact: true })).toHaveValue('40')
    await expect(screen.getByRole('button', { name: 'Serie 2', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    // Unticking still works as before.
    await screen.getByRole('button', { name: 'Serie 2', exact: true }).click()
    await expect(progressOf(screen)).toHaveAttribute('aria-valuetext', /1 de 7 series$/)
  })

  test('empties a field brought down to zero and sends it as nothing', async ({ page }) => {
    const api = await mockApi(page, { 'GET /api/routines': [{ ...gym, exercises: [row] }] })
    await page.goto('/deporte?entreno=1')
    const screen = page.getByRole('dialog', { name: 'Entreno: Fuerza A' })
    await screen.getByRole('button', { name: 'Sumar 2,5 kg, serie 1' }).click()
    await screen.getByRole('button', { name: 'Restar 2,5 kg, serie 1' }).click()
    await expect(screen.getByLabel('Kg, serie 1', { exact: true })).toHaveValue('')
    await expect(screen.getByLabel('Kg, serie 2', { exact: true })).toHaveValue('')
    // A load typed wrong never stays in the field.
    await screen.getByLabel('Kg, serie 3', { exact: true }).fill('1,2,3')
    await expect(screen.getByLabel('Kg, serie 3', { exact: true })).not.toHaveValue('1,2,3')
    await screen.getByLabel('Kg, serie 3', { exact: true }).fill('')
    await screen.getByRole('button', { name: 'Marcar serie 1' }).click()
    await screen.getByRole('button', { name: 'Terminar' }).click()
    await screen.getByRole('button', { name: 'Guardar entreno' }).click()

    await expect(screen).toBeHidden()
    const [sent] = api.sent('POST /api/workouts') as { sets: unknown }[]
    expect(sent?.sets).toEqual([{ exercise: 'Remo', reps: 12, load_kg: null }])
  })

  test('waits for the history before a number can be corrected', async ({ page }) => {
    const api = await mockApi(page, { 'GET /api/routines': [{ ...gym, exercises: [press] }] })
    await page.route('**/api/routines/1/progress', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1500))
      await route.fulfill({ json: [gymProgress[0]] })
    })
    await page.goto('/deporte?entreno=1')
    const screen = page.getByRole('dialog', { name: 'Entreno: Fuerza A' })

    // While it comes: no number to correct, only "…"; the set can be ticked all the same.
    const reps = screen.getByLabel('Repeticiones, serie 2', { exact: true })
    await expect(reps).toHaveValue('')
    await expect(reps).toHaveAttribute('placeholder', '…')
    await expect(reps).toBeDisabled()
    await expect(
      screen.getByRole('button', { name: 'Sumar una repetición, serie 2' }),
    ).toBeDisabled()
    await expect(screen.getByRole('button', { name: 'Sumar 2,5 kg, serie 2' })).toBeDisabled()
    await screen.getByRole('button', { name: 'Serie 1', exact: true }).click()

    // Then the last session, and the boxes can be used.
    await expect(reps).toHaveValue('9')
    await expect(screen.getByLabel('Kg, serie 1', { exact: true })).toHaveValue('37,5')
    await expect(
      screen.getByRole('button', { name: 'Sumar una repetición, serie 2' }),
    ).toBeEnabled()
    await screen.getByRole('button', { name: 'Terminar' }).click()
    await screen.getByRole('button', { name: 'Guardar entreno' }).click()

    await expect(screen).toBeHidden()
    const [sent] = api.sent('POST /api/workouts') as { sets: unknown }[]
    expect(sent?.sets).toEqual([{ exercise: 'Press banca', reps: 10, load_kg: 37.5 }])
  })

  test('ticks a set by time without boxes, and opens them if asked', async ({ page }) => {
    const plank = { name: 'Plancha', sets: 3, reps: '40 s', load: '', rest_seconds: 0, notes: '' }
    await mockApi(page, { 'GET /api/routines': [{ ...gym, exercises: [plank] }] })
    await page.goto('/deporte?entreno=1')
    const screen = page.getByRole('dialog', { name: 'Entreno: Fuerza A' })
    await expect(screen.getByRole('button', { name: 'Serie 3', exact: true })).toBeVisible()
    await expect(screen.getByRole('textbox')).toHaveCount(0)
    await screen.getByRole('button', { name: 'Anotar repeticiones y kilos' }).click()
    await expect(screen.getByLabel('Kg, serie 1', { exact: true })).toHaveValue('')
    await expect(screen.getByRole('textbox')).toHaveCount(6)
  })

  test('leaves a half-done workout unlogged when it is discarded', async ({ page }) => {
    const api = await mockApi(page, { 'GET /api/routines': [gym] })
    await page.goto('/deporte?entreno=1')
    const screen = page.getByRole('dialog', { name: 'Entreno: Fuerza A' })
    await screen.getByRole('button', { name: 'Marcar serie 1' }).click()
    await screen.getByRole('button', { name: 'Siguiente' }).click()
    await screen.getByRole('button', { name: 'Terminar' }).click()
    await expect(screen.getByText('1/7')).toBeVisible()
    await screen.getByRole('button', { name: 'Descartar' }).click()
    await screen.getByRole('button', { name: 'Sí, descartar' }).click()
    await expect(screen).toBeHidden()
    expect(api.sent('POST /api/workouts')).toEqual([])
  })
})

// The press was done three times, the row never: it only has its plan.
const gymProgress = [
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

test.describe('the progress of each exercise', () => {
  async function openLog(page: Page) {
    await page.goto('/deporte')
    const today = page.getByRole('listitem').filter({ hasText: 'Fuerza A' }).first()
    await today.getByRole('button', { name: 'Registrar' }).click()
    return page.getByRole('dialog', { name: 'Registrar entreno' })
  }

  test('notes down the sets done, filled in with the plan', async ({ page }) => {
    const api = await mockApi(page, { 'GET /api/routines': [gym] })
    const form = await openLog(page)
    await form.getByRole('button', { name: 'Anotar series' }).click()

    const bench = form.getByRole('group', { name: 'Series de Press banca' })
    // As planned: 4 × 8-10 with 40 kg.
    await expect(bench.getByLabel(/^Repeticiones/)).toHaveCount(4)
    await expect(bench.getByLabel('Repeticiones, serie 1 de Press banca')).toHaveValue('8')
    await expect(bench.getByLabel('Kg, serie 4 de Press banca')).toHaveValue('40')
    await expect(form.getByText('Planificado: 4 × 8-10, 40 kg, descanso 90 s')).toBeVisible()
    await expect(form.getByLabel('Kg, serie 1 de Remo')).toHaveValue('')

    await bench.getByLabel('Repeticiones, serie 1 de Press banca').fill('10')
    await bench.getByLabel('Kg, serie 4 de Press banca').fill('42.5')
    await form.getByRole('button', { name: 'Quitar serie 3 de Remo' }).click()
    await form.getByRole('button', { name: 'Quitar serie 2 de Remo' }).click()
    // A phone in Spanish types a decimal comma.
    await form.getByLabel('Kg, serie 1 de Remo').fill('30,5')
    await form.getByRole('button', { name: 'Registrar' }).click()

    await expect(form).toBeHidden()
    const [sent] = api.sent('POST /api/workouts') as { sets: unknown }[]
    expect(sent?.sets).toEqual([
      { exercise: 'Press banca', reps: 10, load_kg: 40 },
      { exercise: 'Press banca', reps: 8, load_kg: 40 },
      { exercise: 'Press banca', reps: 8, load_kg: 40 },
      { exercise: 'Press banca', reps: 8, load_kg: 42.5 },
      { exercise: 'Remo', reps: 12, load_kg: 30.5 },
    ])
  })

  test('suggests the load of the last session, never a higher one', async ({ page }) => {
    const api = await mockApi(page, {
      'GET /api/routines': [gym],
      'GET /api/routines/1/progress': gymProgress,
    })
    const form = await openLog(page)
    await form.getByRole('button', { name: 'Anotar series' }).click()

    await expect(
      form.getByText('Última vez, 27 nov: 10 reps con 37,5 kg, 9 reps con 35 kg'),
    ).toBeVisible()
    // The plan says 40 kg, but the last session moved 37,5 and 35: that is what is offered.
    const loads = form.getByRole('group', { name: 'Series de Press banca' }).getByLabel(/^Kg/)
    await expect(loads).toHaveCount(4)
    for (const [index, load] of ['37.5', '35', '35', '35'].entries()) {
      await expect(loads.nth(index)).toHaveValue(load)
    }

    // Writing nothing down is still possible.
    await form.getByRole('button', { name: 'No anotar series' }).click()
    await form.getByRole('button', { name: 'Registrar' }).click()
    await expect(form).toBeHidden()
    expect(api.sent('POST /api/workouts')).toMatchObject([{ routine_id: gym.id, sets: [] }])
  })

  test('opens a workout with its sets and saves them back', async ({ page }) => {
    const sets = [
      { exercise: 'Press banca', reps: 10, load_kg: 40 },
      { exercise: 'Press banca', reps: 8, load_kg: 40 },
    ]
    const api = await mockApi(page, {
      'GET /api/routines': [gym],
      'GET /api/workouts': [{ ...gymToday, sets }],
    })
    await page.goto('/deporte')
    await page.getByRole('button', { name: 'Fuerza A Hecho, 45 min' }).click()
    const form = page.getByRole('dialog', { name: 'Editar entreno' })
    await expect(form.getByLabel('Repeticiones, serie 2 de Press banca')).toHaveValue('8')
    await form.getByRole('button', { name: 'Añadir serie a Press banca' }).click()
    await form.getByLabel('Repeticiones, serie 3 de Press banca').fill('6')
    await form.getByRole('button', { name: 'Guardar' }).click()

    await expect(form).toBeHidden()
    expect(api.sent('PUT /api/workouts/10')).toMatchObject([
      { sets: [...sets, { exercise: 'Press banca', reps: 6, load_kg: 40 }] },
    ])
  })

  test('shows each exercise with its last session and its load over time', async ({ page }) => {
    await mockApi(page, {
      'GET /api/routines': [gym],
      'GET /api/routines/1/progress': gymProgress,
    })
    await page.goto('/deporte?v=rutinas')
    await page.getByText('Fuerza A', { exact: true }).click()
    const items = page.getByRole('list', { name: 'Ejercicios de Fuerza A' }).getByRole('listitem')

    const bench = items.filter({ hasText: 'Press banca' })
    await expect(bench).toContainText('Última vez, 27 nov: 10 reps con 37,5 kg, 9 reps con 35 kg')
    await expect(
      bench.getByRole('img', { name: 'Carga de Press banca: de 35 kg a 37,5 kg' }),
    ).toBeVisible()

    // Without history: only what is planned, and no chart.
    const row = items.filter({ hasText: 'Remo' })
    await expect(row).toContainText('3 × 12')
    await expect(row).not.toContainText('Última vez')
    await expect(row.getByRole('img')).toHaveCount(0)
  })
})

test.describe('on a small phone', () => {
  test.use({ viewport: { width: 375, height: 812 } })

  test('fits the guided workout in 375 px', async ({ page }) => {
    await mockApi(page, { 'GET /api/routines': [gym] })
    await page.goto('/deporte?entreno=1')
    const screen = page.getByRole('dialog', { name: 'Entreno: Fuerza A' })
    await screen.getByRole('button', { name: 'Marcar serie 1' }).click()
    await expect(screen.getByRole('timer')).toBeVisible()
    const overflow = await screen.evaluate((element) => element.scrollWidth - element.clientWidth)
    expect(overflow).toBe(0)
    // Every button, the − and + of each set included, is big enough to touch.
    const buttons = screen.getByRole('button')
    expect(await buttons.count()).toBeGreaterThan(8)
    for (const button of await buttons.all()) {
      const box = await button.boundingBox()
      expect(box?.width).toBeGreaterThanOrEqual(40)
      expect(box?.height).toBeGreaterThanOrEqual(40)
    }
  })

  test('shows the button to tick and the rest without scrolling, with four sets', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 667 })
    await mockApi(page, {
      'GET /api/routines': [gym],
      'GET /api/routines/1/progress': gymProgress,
    })
    await page.goto('/deporte?entreno=1')
    const screen = page.getByRole('dialog', { name: 'Entreno: Fuerza A' })
    // The plan in one big number that does not wrap.
    const plan = screen.getByText('4 × 8-10')
    await expect(plan).toBeInViewport({ ratio: 1 })
    expect((await plan.boundingBox())?.height).toBeLessThan(32)
    await expect(screen.getByText(/^Carga:/)).toHaveCount(0)
    await expect(screen.getByRole('button', { name: 'Marcar serie 1' })).toBeInViewport({
      ratio: 1,
    })
    await screen.getByRole('button', { name: 'Serie 1', exact: true }).click()
    await expect(screen.getByRole('timer')).toBeInViewport({ ratio: 1 })
    await expect(screen.getByRole('button', { name: 'Marcar serie 2' })).toBeInViewport({
      ratio: 1,
    })

    // A new best is a sign inside its row: the rows keep their height.
    const rowBox = await screen.getByRole('listitem').nth(1).boundingBox()
    await screen.getByRole('button', { name: 'Sumar 2,5 kg, serie 1' }).click()
    await expect(screen.getByText('Mejor marca')).toHaveCount(4)
    expect((await screen.getByRole('listitem').nth(1).boundingBox())?.height).toBe(rowBox?.height)
  })

  for (const [scheme, height] of [
    ['light', 667],
    ['dark', 667],
    ['light', 553],
  ] as const) {
    test(`keeps the summary's save button in reach (${scheme}, ${height})`, async ({ page }) => {
      await page.setViewportSize({ width: 375, height })
      await page.emulateMedia({ colorScheme: scheme })
      await mockApi(page, { 'GET /api/routines': [gym] })
      await page.goto('/deporte?entreno=1')
      const screen = page.getByRole('dialog', { name: 'Entreno: Fuerza A' })
      await screen.getByRole('button', { name: 'Serie 4', exact: true }).click()
      await screen.getByRole('button', { name: 'Siguiente' }).click()
      await page.clock.setFixedTime(new Date(NOW.getTime() + 125 * 60_000))
      await screen.getByRole('button', { name: 'Terminar' }).click()

      const save = screen.getByRole('button', { name: 'Guardar entreno' })
      if (height === 667) {
        for (const figure of await screen.getByRole('definition').all()) {
          await expect(figure).toBeInViewport({ ratio: 1 })
        }
      }
      await expect(save).toBeInViewport({ ratio: 1 })
      await expect(screen.getByRole('button', { name: 'Añadir detalles' })).toBeVisible()
      const overflow = await screen.evaluate((element) => element.scrollWidth - element.clientWidth)
      expect(overflow).toBe(0)

      // Opened, the details come effort first, the save button stays in reach, and the scales
      // are big enough to touch and still fit across.
      await screen.getByRole('button', { name: 'Añadir detalles' }).click()
      await expect(screen.getByRole('group').first()).toHaveAccessibleName('Esfuerzo')
      await screen.getByLabel('Nota').scrollIntoViewIfNeeded()
      await expect(save).toBeInViewport({ ratio: 1 })
      const options = screen.locator('label').filter({ has: page.getByRole('radio') })
      expect(await options.count()).toBe(3 + 10 + 11)
      for (const option of await options.all()) {
        const box = await option.boundingBox()
        expect(box?.width).toBeGreaterThanOrEqual(40)
        expect(box?.height).toBeGreaterThanOrEqual(40)
      }
      expect(await screen.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0)
    })
  }

  /** Whether an element is wholly above the summary's fixed buttons, and in view. */
  async function clearOfTheButtons(page: Page, name: string) {
    const screen = page.getByRole('dialog', { name: 'Entreno: Fuerza A' })
    const element = await screen.getByRole('button', { name }).boundingBox()
    const actions = await screen.getByRole('group', { name: 'Acciones' }).boundingBox()
    expect(element && actions && element.y >= 0 && element.y + element.height <= actions.y).toBe(
      true,
    )
  }

  test('fits the closed summary at 375×553, also after a failed save', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 553 })
    const api = await mockApi(page, { 'GET /api/routines': [gym] })
    await page.route('**/api/workouts', (route) =>
      route.request().method() === 'POST'
        ? route.fulfill({ status: 503, json: { detail: 'Unavailable' } })
        : route.fallback(),
    )
    await page.goto('/deporte?entreno=1')
    const screen = page.getByRole('dialog', { name: 'Entreno: Fuerza A' })
    await screen.getByRole('button', { name: 'Serie 4', exact: true }).click()
    await screen.getByRole('button', { name: 'Siguiente' }).click()
    await screen.getByRole('button', { name: 'Terminar' }).click()
    const scrolls = () => screen.evaluate((element) => element.scrollHeight - element.clientHeight)
    expect(await scrolls()).toBeLessThanOrEqual(0)
    await clearOfTheButtons(page, 'Añadir detalles')

    await screen.getByRole('button', { name: 'Guardar entreno' }).click()
    await expect(screen.getByRole('alert')).toBeVisible()
    expect(await scrolls()).toBeLessThanOrEqual(0)
    await clearOfTheButtons(page, 'Añadir detalles')
    expect(api.sent('POST /api/workouts')).toEqual([])
  })

  for (const height of [667, 553]) {
    test(`brings the details into view when they open (${height})`, async ({ page }) => {
      await page.setViewportSize({ width: 375, height })
      await mockApi(page, { 'GET /api/routines': [gym] })
      await page.goto('/deporte?entreno=1')
      const screen = page.getByRole('dialog', { name: 'Entreno: Fuerza A' })
      await screen.getByRole('button', { name: 'Serie 4', exact: true }).click()
      await screen.getByRole('button', { name: 'Siguiente' }).click()
      await screen.getByRole('button', { name: 'Terminar' }).click()
      await screen.getByRole('button', { name: 'Añadir detalles' }).click()
      // The whole first row of the effort scale, above the fixed buttons.
      for (const name of ['1', '6']) {
        const option = screen
          .getByRole('group', { name: 'Esfuerzo' })
          .getByRole('radio', { name, exact: true })
        await expect(option).toBeInViewport({ ratio: 1 })
        const box = await option.boundingBox()
        const actions = await screen.getByRole('group', { name: 'Acciones' }).boundingBox()
        expect(box && actions && box.y + box.height <= actions.y).toBe(true)
      }
    })
  }

  test('fits big totals in their figure and leaves no gap with three', async ({ page }) => {
    const heavy = { ...press, sets: 8, reps: '10', load: '199,5 kg' }
    await mockApi(page, { 'GET /api/routines': [{ ...gym, exercises: [heavy, row] }] })
    await page.goto('/deporte?entreno=1')
    const screen = page.getByRole('dialog', { name: 'Entreno: Fuerza A' })
    await screen.getByRole('button', { name: 'Serie 8', exact: true }).click()
    await screen.getByRole('button', { name: 'Siguiente' }).click()
    await screen.getByRole('button', { name: 'Terminar' }).click()
    const kilos = screen.getByRole('definition').filter({ hasText: 'kg' })
    // Whole kilos in the summary: 8 × 10 × 199,5.
    await expect(kilos).toHaveText('15.960 kg')
    expect(await kilos.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0)

    // Without loads there are three figures: the last one takes the whole row.
    await screen.getByRole('button', { name: 'Volver al entreno' }).click()
    await screen.getByRole('button', { name: 'Anterior' }).click()
    await screen.getByRole('button', { name: 'Serie 1', exact: true }).click()
    await screen.getByRole('button', { name: 'Siguiente' }).click()
    await screen.getByRole('button', { name: 'Serie 1', exact: true }).click()
    await screen.getByRole('button', { name: 'Terminar' }).click()
    await expect(screen.getByRole('definition')).toHaveCount(3)
    const grid = await screen
      .getByRole('definition')
      .first()
      .evaluate((dd) => {
        const list = dd.closest('dl') as HTMLElement
        const last = list.lastElementChild as HTMLElement
        return { list: list.clientWidth, last: last.offsetWidth }
      })
    expect(grid.last).toBe(grid.list)
  })

  test('fits the sets of a workout in 375 px', async ({ page }) => {
    await mockApi(page, {
      'GET /api/routines': [gym],
      'GET /api/routines/1/progress': gymProgress,
    })
    await page.goto('/deporte')
    await page.getByRole('button', { name: 'Registrar' }).first().click()
    const form = page.getByRole('dialog', { name: 'Registrar entreno' })
    await form.getByRole('button', { name: 'Anotar series' }).click()
    await expect(form.getByLabel('Kg, serie 1 de Press banca')).toBeVisible()
    const overflow = await form.evaluate((element) => element.scrollWidth - element.clientWidth)
    expect(overflow).toBe(0)
  })

  for (const view of ['semana', 'registro', 'rutinas', 'indicaciones', 'cuerpo']) {
    test(`fits 375 px without scrolling sideways (${view})`, async ({ page }) => {
      await mockApi(page, {
        'GET /api/routines': [gym, knee, run],
        'GET /api/workouts': [gymToday],
        'GET /api/guidelines': [noJumps, water, shoulder],
        'GET /api/measurements': [
          { day: '2026-10-05', weight_kg: 73.9, waist_cm: null, note: '' },
          { day: TODAY, weight_kg: 73.1, waist_cm: 84, note: 'Después de las vacaciones' },
        ],
      })
      await page.goto(`/deporte?v=${view}`)
      await expect(page.getByRole('tab', { name: 'Cuerpo' })).toBeVisible()
      await expect(page.getByText('Cargando…')).toHaveCount(0)
      // A string, not a function: these files are checked without the browser's types.
      const overflow = await page.evaluate<number>(
        'document.documentElement.scrollWidth - document.documentElement.clientWidth',
      )
      expect(overflow).toBe(0)
    })
  }
})

test.describe('the guided workout at a glance', () => {
  const benchId = 'Barbell_Bench_Press_-_Medium_Grip'
  const linkedPress = { ...press, catalog_id: benchId }
  const squat = {
    name: 'Sentadilla',
    catalog_id: 'Barbell_Squat',
    sets: 3,
    reps: '8',
    load: '60 kg',
    rest_seconds: 120,
    notes: '',
  }
  const curl = { ...squat, name: 'Curl', catalog_id: 'Barbell_Curl', load: '20 kg' }
  const picturesOf = (screen: Locator, id: string) =>
    screen.locator(`img[src="/exercises/${id}/0.webp"], img[src="/exercises/${id}/1.webp"]`)

  test('shows the picture of a linked exercise, an icon for the rest, and no note', async ({
    page,
  }) => {
    await mockApi(page, {
      'GET /api/routines': [{ ...gym, exercises: [linkedPress, row, squat] }],
      'GET /api/exercises': catalog,
    })
    await page.goto('/deporte?entreno=1')
    const screen = page.getByRole('dialog', { name: 'Entreno: Fuerza A' })
    await expect(screen.getByRole('heading', { name: 'Press banca' })).toBeVisible()
    // Both positions, there from the start so that alternating them never jumps.
    await expect(picturesOf(screen, benchId).first()).toBeVisible()
    expect(await picturesOf(screen, benchId).count()).toBeGreaterThanOrEqual(2)
    await expect(screen.getByText('Sin foto')).toHaveCount(0)
    await expect(screen.getByText('Bajar despacio')).toHaveCount(0)
    // The plan as big numbers: the sets and the rest (the load is in the rows).
    await expect(screen.getByText('4 × 8-10')).toBeVisible()
    await expect(screen.getByText('1:30')).toBeVisible()

    // A tap stops the pictures; then each tap shows the other one.
    await screen.getByRole('button', { name: 'Detener la foto' }).click()
    const other = screen.getByRole('button', { name: 'Ver la otra foto' })
    const shown = () => screen.locator('span.opacity-100 > img.object-contain').getAttribute('src')
    const before = await shown()
    await other.click()
    await expect.poll(shown).not.toBe(before)

    await screen.getByRole('button', { name: 'Siguiente' }).click()
    await expect(screen.getByRole('heading', { name: 'Remo' })).toBeVisible()
    await expect(screen.getByText('Sin foto')).toHaveCount(1)
    await expect(screen.locator('img[src^="/exercises/"]')).toHaveCount(0)
  })

  test('never moves the pictures by itself when less motion is asked for', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await mockApi(page, {
      'GET /api/routines': [{ ...gym, exercises: [linkedPress] }],
      'GET /api/exercises': catalog,
    })
    await page.goto('/deporte?entreno=1')
    const screen = page.getByRole('dialog', { name: 'Entreno: Fuerza A' })
    await expect(screen.getByRole('button', { name: 'Ver la otra foto' })).toBeVisible()
    await expect(screen.getByRole('button', { name: 'Detener la foto' })).toHaveCount(0)
  })

  test('shows the neutral icon while the catalog is not there', async ({ page }) => {
    await mockApi(page, { 'GET /api/routines': [{ ...gym, exercises: [linkedPress] }] })
    await page.goto('/deporte?entreno=1')
    const screen = page.getByRole('dialog', { name: 'Entreno: Fuerza A' })
    await expect(screen.getByText('Sin foto')).toHaveCount(1)
    await expect(screen.getByRole('button', { name: 'Marcar serie 1' })).toBeVisible()
  })

  test('opens the card with the steps, the note and the last session', async ({ page }) => {
    const rowProgress = {
      exercise: 'Remo',
      last: { day: '2026-11-25', sets: [{ reps: 12, load_kg: null }] },
      history: [],
    }
    await mockApi(page, {
      // The squat here has no link, note or history.
      'GET /api/routines': [
        { ...gym, exercises: [linkedPress, row, { ...squat, catalog_id: null }] },
      ],
      'GET /api/routines/1/progress': [gymProgress[0], rowProgress, gymProgress[1]],
      'GET /api/exercises': catalog,
    })
    await page.goto('/deporte?entreno=1')
    const screen = page.getByRole('dialog', { name: 'Entreno: Fuerza A' })
    // The button says there is a note of the person's own.
    await screen.getByRole('button', { name: 'Cómo se hace, con tu nota' }).click()

    const card = page.getByRole('dialog', { name: 'Press banca' })
    await expect(
      card.getByRole('region', { name: 'Cómo se hace' }).getByRole('listitem'),
    ).toHaveText(['1Colócate.', '2Haz el movimiento y vuelve.'])
    await expect(card.getByRole('list', { name: 'Músculos y material' })).toContainText('Pecho')
    await expect(card.getByRole('region', { name: 'Tu nota' })).toContainText('Bajar despacio')
    const last = card.getByRole('region', { name: 'Última vez · 27 nov' })
    await expect(last.getByRole('listitem')).toHaveText(['10 × 37,5 kg', '9 × 35 kg'])
    // The best mark says what it is: a load and the day it was lifted.
    await expect(card.getByRole('region', { name: 'Mejor marca' })).toContainText('37,5 kg27 nov')
    await expect(card.getByRole('figure')).toBeVisible()

    // Closing the card leaves the workout where it was.
    await card.getByRole('button', { name: 'Cerrar' }).click()
    await expect(card).toBeHidden()
    await expect(screen.getByRole('heading', { name: 'Press banca' })).toBeVisible()

    // Without the catalog or a note, only what there is: the last time.
    await screen.getByRole('button', { name: 'Siguiente' }).click()
    await screen.getByRole('button', { name: 'Cómo se hace' }).click()
    const rowCard = page.getByRole('dialog', { name: 'Remo' })
    await expect(rowCard.getByRole('region')).toHaveCount(1)
    await expect(rowCard.getByRole('region', { name: 'Última vez · 25 nov' })).toContainText(
      '12 reps',
    )
    await expect(rowCard.locator('img')).toHaveCount(0)
    await rowCard.getByRole('button', { name: 'Cerrar' }).click()

    // With nothing at all to show, there is no card to open.
    await screen.getByRole('button', { name: 'Siguiente' }).click()
    await expect(screen.getByRole('heading', { name: 'Sentadilla' })).toBeVisible()
    await expect(screen.getByRole('button', { name: /Cómo se hace/ })).toHaveCount(0)
  })

  test('jumps to any exercise from the list, which marks those done', async ({ page }) => {
    await mockApi(page, {
      'GET /api/routines': [{ ...gym, exercises: [linkedPress, row, squat, curl] }],
      'GET /api/exercises': catalog,
    })
    await page.goto('/deporte?entreno=1')
    const screen = page.getByRole('dialog', { name: 'Entreno: Fuerza A' })
    await screen.getByRole('button', { name: 'Serie 4', exact: true }).click()
    // Done: the next exercise is the big button.
    await expect(screen.getByRole('button', { name: /Marcar serie/ })).toHaveCount(0)
    await expect(screen.getByRole('button', { name: 'Siguiente' })).toHaveText('Siguiente')

    await screen.getByRole('button', { name: 'Lista de ejercicios' }).click()
    const list = page.getByRole('dialog', { name: 'Ejercicios' })
    const items = list.getByRole('listitem').getByRole('button')
    await expect(items).toHaveCount(4)
    await expect(items.nth(0)).toContainText('hecho')
    await expect(items.nth(0)).toHaveAttribute('aria-current', 'step')
    await expect(items.nth(1)).toContainText('0/3')
    await expect(items.nth(3).locator('img')).toHaveCount(1)
    await items.nth(3).click()

    await expect(list).toBeHidden()
    await expect(screen.getByRole('heading', { name: 'Curl' })).toBeVisible()
    await expect(progressOf(screen)).toHaveAttribute('aria-valuetext', /^Ejercicio 4 de 4, 4 de 13/)
  })

  test('shows a segment for each exercise and the time since the start', async ({ page }) => {
    await mockApi(page, { 'GET /api/routines': [{ ...gym, exercises: [press, row, squat] }] })
    await page.goto('/deporte?entreno=1')
    const screen = page.getByRole('dialog', { name: 'Entreno: Fuerza A' })
    const segments = progressOf(screen).locator('[data-state]')
    await expect(segments).toHaveCount(3)
    await expect(segments.nth(0)).toHaveAttribute('data-state', 'current')
    await expect(screen.getByText('Tiempo: 0:00')).toBeVisible()

    await screen.getByRole('button', { name: 'Serie 4', exact: true }).click()
    await screen.getByRole('button', { name: 'Siguiente' }).click()
    await screen.getByRole('button', { name: 'Serie 1', exact: true }).click()
    await screen.getByRole('button', { name: 'Siguiente' }).click()
    await expect
      .poll(() => segments.evaluateAll((all) => all.map((one) => one.getAttribute('data-state'))))
      .toEqual(['done', 'started', 'current'])
    await page.clock.setFixedTime(new Date(NOW.getTime() + 125_000))
    await expect(screen.getByText('Tiempo: 2:05')).toBeVisible()
  })

  test('folds the guidelines for the routine into a line that opens', async ({ page }) => {
    const guideline = {
      id: 1,
      title: 'Sin peso por encima de la cabeza',
      body: 'Hasta la revisión del hombro.',
      starts_on: '2026-11-01',
      ends_on: null,
      routine_ids: [gym.id],
      for_routines: true,
    }
    const elsewhere = { ...guideline, id: 2, title: 'Solo para otra', routine_ids: [knee.id] }
    await mockApi(page, {
      'GET /api/routines': [gym, knee],
      'GET /api/guidelines': [guideline, elsewhere],
    })
    await page.goto('/deporte?entreno=1')
    const screen = page.getByRole('dialog', { name: 'Entreno: Fuerza A' })
    const line = screen.getByRole('button', { name: 'Sin peso por encima de la cabeza' })
    await expect(line).toHaveAttribute('aria-expanded', 'false')
    await expect(screen.getByText('Hasta la revisión del hombro.')).toHaveCount(0)
    await expect(screen.getByText('Solo para otra')).toHaveCount(0)
    await line.click()
    await expect(line).toHaveAttribute('aria-expanded', 'true')
    await expect(screen.getByText('Hasta la revisión del hombro.')).toBeVisible()
  })

  for (const height of [667, 553]) {
    test(`fits the picture, the name, the plan and the button on a phone (${height})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 375, height })
      await mockApi(page, {
        'GET /api/routines': [{ ...gym, exercises: [linkedPress] }],
        'GET /api/routines/1/progress': [gymProgress[0]],
        'GET /api/exercises': catalog,
      })
      await page.goto('/deporte?entreno=1')
      const screen = page.getByRole('dialog', { name: 'Entreno: Fuerza A' })
      const bar = screen.locator('footer')
      const top = async () => (await bar.boundingBox())?.y ?? 0
      for (const thing of [
        // The picture's frame, which the button that stops it covers.
        screen.getByRole('button', { name: 'Detener la foto' }),
        screen.getByRole('heading', { name: 'Press banca' }),
        screen.getByText('4 × 8-10'),
        screen.getByRole('button', { name: 'Serie 1', exact: true }),
      ]) {
        await expect(thing).toBeInViewport({ ratio: 1 })
        const box = await thing.boundingBox()
        expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(await top())
      }
      await expect(screen.getByRole('button', { name: 'Marcar serie 1' })).toBeInViewport({
        ratio: 1,
      })
      if (height === 667) {
        // And every one of its four sets, above the bar.
        const fourth = screen.getByRole('button', { name: 'Serie 4', exact: true })
        const box = await fourth.boundingBox()
        expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(await top())
      }
    })
  }

  test('keeps the next set above the bar with the rest running, with six sets', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 667 })
    await mockApi(page, {
      'GET /api/routines': [{ ...gym, exercises: [{ ...linkedPress, sets: 6 }] }],
      'GET /api/exercises': catalog,
    })
    await page.goto('/deporte?entreno=1')
    const screen = page.getByRole('dialog', { name: 'Entreno: Fuerza A' })
    const bar = screen.locator('footer')
    for (const number of [1, 2, 3, 4]) {
      await screen.getByRole('button', { name: `Marcar serie ${number}` }).click()
      await expect(screen.getByRole('timer')).toBeVisible()
      const next = screen.getByRole('button', { name: `Serie ${number + 1}`, exact: true })
      await expect(async () => {
        const box = await next.boundingBox()
        const barTop = (await bar.boundingBox())?.y ?? 0
        expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(barTop)
        expect(box?.y ?? -1).toBeGreaterThanOrEqual(0)
      }).toPass()
    }
  })

  test('lets nothing overflow sideways with a long name and a long note', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 })
    const note = `${'Mantener la espalda pegada al banco y los pies firmes. '.repeat(8)}https://example.com/${'una-direccion-muy-larga-'.repeat(4)}`
    const long = {
      ...linkedPress,
      name: 'Remo con cuerda en polea para deltoides posterior',
      catalog_id: 'Cable_Rope_Rear-Delt_Rows',
      notes: note,
    }
    await mockApi(page, {
      'GET /api/routines': [{ ...gym, exercises: [long, row] }],
      'GET /api/routines/1/progress': [gymProgress[0], gymProgress[1]],
      'GET /api/exercises': catalog,
    })
    await page.goto('/deporte?entreno=1')
    const screen = page.getByRole('dialog', { name: 'Entreno: Fuerza A' })
    await expect(screen.getByRole('heading', { name: long.name })).toBeVisible()
    const fits = (locator: Locator) =>
      locator.evaluate((element) => element.scrollWidth <= element.clientWidth)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375)
    expect(await fits(screen)).toBe(true)

    await screen.getByRole('button', { name: /Cómo se hace/ }).click()
    const card = page.getByRole('dialog', { name: long.name })
    await expect(card.getByRole('region', { name: 'Tu nota' })).toBeVisible()
    expect(await fits(card)).toBe(true)
    await card.getByRole('button', { name: 'Cerrar' }).click()

    await screen.getByRole('button', { name: 'Lista de ejercicios' }).click()
    const list = page.getByRole('dialog', { name: 'Ejercicios' })
    await expect(list.getByRole('button', { name: new RegExp(long.name) })).toBeVisible()
    expect(await fits(list)).toBe(true)
    for (const button of await page.getByRole('dialog').last().getByRole('button').all()) {
      const box = await button.boundingBox()
      expect(box?.height).toBeGreaterThanOrEqual(40)
    }
  })
})

test.describe('the guided workout with everyday data', () => {
  const benchId = 'Barbell_Bench_Press_-_Medium_Grip'
  const linkedPress = { ...press, catalog_id: benchId }
  const name49 = 'Remo con cuerda en polea para deltoides posterior'
  const guidelineOf = (id: number, title: string) => ({
    id,
    title,
    body: 'Hasta la próxima revisión con el fisioterapeuta, sin forzar la articulación.',
    starts_on: '2026-11-01',
    ends_on: null,
    routine_ids: [gym.id],
    for_routines: true,
  })

  /** Whether nothing in the page or the given element is wider than it. */
  async function noSideways(page: Page, element: Locator) {
    const width = page.viewportSize()?.width ?? 0
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    expect(
      await element.evaluate((one) => one.scrollWidth - one.clientWidth),
      'sideways overflow',
    ).toBe(0)
  }

  /** Whether an element lies within the width of the window. */
  async function withinWidth(page: Page, element: Locator) {
    const box = await element.boundingBox()
    expect(box?.x ?? -1).toBeGreaterThanOrEqual(0)
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(page.viewportSize()?.width ?? 0)
  }

  for (const width of [375, 1280]) {
    test(`stays as wide as the window with long names and guidelines (${width})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: width === 375 ? 667 : 800 })
      const routine = {
        ...gym,
        name: 'Fuerza de tren superior con gomas y mancuernas',
        exercises: [{ ...linkedPress, name: name49, notes: 'Bajar despacio' }, row],
      }
      expect(routine.name.length).toBeGreaterThanOrEqual(45)
      await mockApi(page, {
        'GET /api/routines': [routine],
        'GET /api/routines/1/progress': gymProgress,
        'GET /api/exercises': catalog,
        'GET /api/guidelines': [
          guidelineOf(1, 'Hombro: sin press por encima de la cabeza ahora'),
          guidelineOf(2, 'Rodilla: sin saltos'),
        ],
      })
      await page.goto('/deporte?entreno=1')
      const screen = page.getByRole('dialog', { name: `Entreno: ${routine.name}` })
      await expect(screen.getByRole('heading', { name: name49 })).toBeVisible()
      await noSideways(page, screen)
      await withinWidth(page, screen.getByRole('button', { name: 'Salir' }))
      await withinWidth(page, screen.getByRole('button', { name: 'Siguiente' }))
      await withinWidth(page, screen.getByLabel('Kg, serie 1', { exact: true }))

      // With the guidelines open.
      await screen.getByRole('button', { name: /Hombro: sin press/ }).click()
      await expect(screen.getByText('Rodilla: sin saltos').last()).toBeVisible()
      await noSideways(page, screen)
      await withinWidth(page, screen.getByRole('button', { name: 'Salir' }))

      // In the list of exercises.
      await screen.getByRole('button', { name: 'Lista de ejercicios' }).click()
      const list = page.getByRole('dialog', { name: 'Ejercicios' })
      await expect(list.getByRole('listitem')).toHaveCount(2)
      await noSideways(page, list)
      await list.getByRole('button', { name: 'Cerrar' }).click()

      // In the card.
      await screen.getByRole('button', { name: /Cómo se hace/ }).click()
      const card = page.getByRole('dialog', { name: name49 })
      await expect(card.getByRole('region', { name: 'Tu nota' })).toBeVisible()
      await noSideways(page, card)
    })
  }

  for (const height of [667, 553]) {
    test(`keeps the next set above the bar, from the first tick and after a skip (${height})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 375, height })
      await mockApi(page, {
        'GET /api/routines': [{ ...gym, exercises: [{ ...linkedPress, sets: 5 }] }],
        'GET /api/exercises': catalog,
      })
      await page.goto('/deporte?entreno=1')
      const screen = page.getByRole('dialog', { name: 'Entreno: Fuerza A' })
      const bar = screen.locator('footer')
      async function nextAboveBar(number: number) {
        const next = screen.getByRole('button', { name: `Serie ${number}`, exact: true })
        await expect(async () => {
          const box = await next.boundingBox()
          const barTop = (await bar.boundingBox())?.y ?? 0
          expect(box?.y ?? -1).toBeGreaterThanOrEqual(0)
          expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(barTop)
        }).toPass({ timeout: 3000 })
      }
      // The first tick: no rest running before it, the bar grows with it.
      await screen.getByRole('button', { name: 'Marcar serie 1' }).click()
      await expect(screen.getByRole('timer')).toBeVisible()
      await nextAboveBar(2)
      for (const number of [2, 3, 4]) {
        // The rest skipped first: the bar shrinks, then grows again with the tick.
        await screen.getByRole('button', { name: 'Saltar' }).click()
        await expect(screen.getByRole('timer')).toHaveCount(0)
        await screen.getByRole('button', { name: `Marcar serie ${number}` }).click()
        await expect(screen.getByRole('timer')).toBeVisible()
        await nextAboveBar(number + 1)
      }
    })
  }

  test('opens each exercise at its top, however far down the last one was', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 553 })
    await mockApi(page, {
      'GET /api/routines': [{ ...gym, exercises: [linkedPress, row, linkedPress] }],
      'GET /api/exercises': catalog,
    })
    await page.goto('/deporte?entreno=1')
    const screen = page.getByRole('dialog', { name: 'Entreno: Fuerza A' })
    const scrolled = () => screen.evaluate((dialog) => dialog.scrollTop)
    const toBottom = () => screen.evaluate((dialog) => dialog.scrollTo(0, dialog.scrollHeight))

    await toBottom()
    expect(await scrolled()).toBeGreaterThan(0)
    await screen.getByRole('button', { name: 'Siguiente' }).click()
    await expect(screen.getByRole('heading', { name: 'Remo' })).toBeVisible()
    await expect.poll(scrolled).toBe(0)

    await toBottom()
    await screen.getByRole('button', { name: 'Anterior' }).click()
    await expect.poll(scrolled).toBe(0)

    await toBottom()
    await screen.getByRole('button', { name: 'Lista de ejercicios' }).click()
    await page.getByRole('dialog', { name: 'Ejercicios' }).getByRole('listitem').nth(2).click()
    await expect.poll(scrolled).toBe(0)
    await expect(screen.getByRole('button', { name: 'Salir' })).toBeInViewport()
  })

  test('grows the picture with a taller screen, up to the whole width', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 })
    await mockApi(page, {
      'GET /api/routines': [{ ...gym, exercises: [linkedPress] }],
      'GET /api/exercises': catalog,
    })
    await page.goto('/deporte?entreno=1')
    const screen = page.getByRole('dialog', { name: 'Entreno: Fuerza A' })
    const picture = screen.locator('span.opacity-100 > img.object-contain')
    await expect
      .poll(() => picture.evaluate((image: HTMLImageElement) => image.naturalWidth))
      .toBeGreaterThan(0)
    // The width the picture really takes in its frame, shown whole.
    const drawn = await picture.evaluate((image: HTMLImageElement) => {
      const frame = image.getBoundingClientRect()
      const ratio = image.naturalWidth / image.naturalHeight
      return Math.min(frame.width, frame.height * ratio)
    })
    expect(drawn).toBeGreaterThanOrEqual(330)
    await expect(screen.getByRole('button', { name: 'Marcar serie 1' })).toBeInViewport({
      ratio: 1,
    })
  })

  test('keeps the card button off the icon of an exercise without a picture', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 })
    await mockApi(page, { 'GET /api/routines': [{ ...gym, exercises: [press] }] })
    await page.goto('/deporte?entreno=1')
    const screen = page.getByRole('dialog', { name: 'Entreno: Fuerza A' })
    const button = await screen.getByRole('button', { name: /Cómo se hace/ }).boundingBox()
    const icon = await screen.locator('svg.lucide-dumbbell').boundingBox()
    expect(button && icon).toBeTruthy()
    if (!button || !icon) return
    const apart =
      icon.x + icon.width <= button.x ||
      button.x + button.width <= icon.x ||
      icon.y + icon.height <= button.y ||
      button.y + button.height <= icon.y
    expect(apart).toBe(true)
  })

  test('shows the neutral icon for a picture that does not load', async ({ page }) => {
    await page.route('**/exercises/Barbell_Bench_Press_-_Medium_Grip/*.webp', (route) =>
      route.fulfill({ status: 404, body: '' }),
    )
    await mockApi(page, {
      'GET /api/routines': [{ ...gym, exercises: [linkedPress] }],
      'GET /api/exercises': catalog,
    })
    await page.goto('/deporte?entreno=1')
    const screen = page.getByRole('dialog', { name: 'Entreno: Fuerza A' })
    await expect(screen.getByText('Sin foto')).toHaveCount(1)
    await expect(screen.locator('img[src^="/exercises/"]')).toHaveCount(0)
  })

  test('puts the person’s own note before the catalog’s steps on the card', async ({ page }) => {
    await mockApi(page, {
      'GET /api/routines': [{ ...gym, exercises: [linkedPress] }],
      'GET /api/exercises': catalog,
    })
    await page.goto('/deporte?entreno=1')
    const screen = page.getByRole('dialog', { name: 'Entreno: Fuerza A' })
    await screen.getByRole('button', { name: 'Cómo se hace, con tu nota' }).click()
    const card = page.getByRole('dialog', { name: 'Press banca' })
    await expect(card.getByRole('region')).toHaveText([/^Tu nota/, /^Cómo se hace/])
  })
})
