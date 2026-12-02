// "Dime qué apunto", in Añadir: a sentence for the assistant, its answer and what it wrote down.
// What the assistant understands and saves is the API's (pytest); here, what the visor sends and
// shows.
import { expect, test, type Page } from '@playwright/test'

import { mockApi, NOW, TODAY } from './api.ts'

const ENABLED = { 'GET /api/assistant': { enabled: true, voice: false } }
const LISTENS = { 'GET /api/assistant': { enabled: true, voice: true } }

/**
 * A microphone that records without one: the browser's recorder, replaced by one that "records"
 * the bytes of "voz" as WebM. `denied` is a person who says no to the permission; `asks` one
 * who has not answered yet (`window.microphone.allow()` is their yes); `silent` a recorder that
 * records nothing (a tap too short).
 */
async function fakeMicrophone(page: Page, { denied = false, asks = false, silent = false } = {}) {
  await page.addInitScript(
    ({ denied, asks, silent }) => {
      const log = { asked: 0, released: 0 }
      const stream = { getTracks: () => [{ stop: () => (log.released += 1) }] }
      const waiting: (() => void)[] = []
      Object.assign(window, {
        microphone: Object.assign(log, { allow: () => waiting.splice(0).forEach((go) => go()) }),
      })
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: {
          getUserMedia: async () => {
            log.asked += 1
            if (denied) throw new DOMException('Denied.', 'NotAllowedError')
            if (asks) await new Promise<void>((resolve) => waiting.push(resolve))
            return stream
          },
        },
      })
      class FakeRecorder extends EventTarget {
        static isTypeSupported = (type: string) => type.startsWith('audio/webm')
        static last: FakeRecorder | null = null
        mimeType = 'audio/webm;codecs=opus'
        state = 'inactive'
        start() {
          this.state = 'recording'
          FakeRecorder.last = this
        }
        stop() {
          if (this.state === 'inactive') return
          this.state = 'inactive'
          const data = new Blob(silent ? [] : ['voz'], { type: this.mimeType })
          this.dispatchEvent(Object.assign(new Event('dataavailable'), { data }))
          this.dispatchEvent(new Event('stop'))
        }
      }
      // The microphone going away by itself (a call, headphones taken off) stops the recorder.
      Object.assign(window, {
        MediaRecorder: FakeRecorder,
        unplugMicrophone: () => FakeRecorder.last?.stop(),
      })
    },
    { denied, asks, silent },
  )
}

/** The microphone's log, without what is not a count. */
async function microphone(page: Page) {
  return page.evaluate(() => {
    const { asked, released } = (window as unknown as { microphone: Record<string, number> })
      .microphone
    return { asked, released }
  })
}

/** "voz", as the fake microphone records it, in base64. */
const VOZ = { data: 'dm96', media_type: 'audio/webm;codecs=opus' }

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

test('says the sentence with the microphone, and shows what was understood', async ({ page }) => {
  await fakeMicrophone(page)
  const api = await mockApi(page, {
    ...LISTENS,
    'POST /api/assistant': {
      reply: 'Apuntado: 12 € en la frutería, hoy.',
      changes: [change({ kind: 'expense', title: 'Frutería', amount_cents: 1200 })],
      conversation: null,
      heard: '12 euros en la frutería',
    },
  })
  const sheet = await openSheet(page)
  await sheet.getByRole('button', { name: 'Decirlo' }).click()
  await expect(sheet.getByText('Grabando…')).toBeVisible()
  await sheet.getByRole('button', { name: 'Parar y enviar' }).click()

  // What was said reached the assistant, as it was recorded.
  await expect
    .poll(() => api.sent('POST /api/assistant'))
    .toEqual([{ audio: VOZ, conversation: null }])
  await expect(sheet.getByText('He entendido: «12 euros en la frutería»')).toBeVisible()
  await expect(sheet.getByText('Apuntado: 12 € en la frutería, hoy.')).toBeVisible()
  await expect(sheet.getByRole('list', { name: 'Apuntado' }).getByRole('listitem')).toHaveText([
    'GastoFrutería · 12,00 € · Hoy',
  ])
  await expect(sheet.getByText('Grabando…')).toBeHidden()
  // The microphone was let go.
  expect(await microphone(page)).toEqual({ asked: 1, released: 1 })
})

test('answers its question by voice, and a recording without words leaves it waiting', async ({
  page,
}) => {
  await fakeMicrophone(page)
  const api = await mockApi(page, {
    ...LISTENS,
    'POST /api/assistant': {
      reply: '¿Cuánto fue?',
      changes: [],
      conversation: 'c0ffee',
      heard: 'He comprado fruta',
    },
  })
  const sheet = await openSheet(page)
  const speak = async () => {
    await sheet.getByRole('button', { name: 'Decirlo' }).click()
    await sheet.getByRole('button', { name: 'Parar y enviar' }).click()
  }
  await speak()
  await expect(sheet.getByText('¿Cuánto fue?')).toBeVisible()

  // Only noise: nothing ran, and the question is still the one to answer.
  api.answer('POST /api/assistant', {
    reply: 'No he entendido la grabación. Dilo otra vez, o escríbelo.',
    changes: [],
    conversation: 'c0ffee',
    heard: '',
  })
  await speak()
  await expect(sheet.getByText('No he entendido la grabación.')).toBeVisible()
  // The question is still on screen, with what was understood of the sentence it asks about.
  await expect(sheet.getByText('¿Cuánto fue?')).toBeVisible()
  await expect(sheet.getByText('He entendido: «He comprado fruta»')).toBeVisible()

  api.answer('POST /api/assistant', {
    reply: 'Apuntado: 12 € de fruta.',
    changes: [change({ kind: 'expense', title: 'Fruta', amount_cents: 1200 })],
    conversation: null,
    heard: '12 euros',
  })
  await speak()
  await expect(sheet.getByText('Apuntado: 12 € de fruta.')).toBeVisible()
  expect(api.sent('POST /api/assistant')).toEqual([
    { audio: VOZ, conversation: null },
    { audio: VOZ, conversation: 'c0ffee' },
    { audio: VOZ, conversation: 'c0ffee' },
  ])
})

test('says what to do when the microphone is not allowed', async ({ page }) => {
  await fakeMicrophone(page, { denied: true })
  const api = await mockApi(page, LISTENS)
  const sheet = await openSheet(page)
  await sheet.getByRole('button', { name: 'Decirlo' }).click()
  await expect(
    sheet.getByText('Sin permiso para el micrófono. Puedes escribirlo, o dictarlo con el teclado.'),
  ).toBeVisible()
  await expect(sheet.getByRole('button', { name: 'Decirlo' })).toBeVisible()
  expect(api.sent('POST /api/assistant')).toEqual([])
})

test('closing the sheet while recording sends nothing and lets the microphone go', async ({
  page,
}) => {
  await fakeMicrophone(page)
  const api = await mockApi(page, LISTENS)
  const sheet = await openSheet(page)
  await sheet.getByRole('button', { name: 'Decirlo' }).click()
  await expect(sheet.getByText('Grabando…')).toBeVisible()
  await sheet.getByRole('button', { name: 'Cerrar' }).click()
  await expect(sheet).toBeHidden()
  expect(await microphone(page)).toEqual({ asked: 1, released: 1 })
  expect(api.sent('POST /api/assistant')).toEqual([])
})

test('a sheet closed while the microphone is being asked for never records', async ({ page }) => {
  await fakeMicrophone(page, { asks: true })
  const api = await mockApi(page, LISTENS)
  await page.clock.install({ time: NOW })
  const sheet = await openSheet(page)
  const button = sheet.getByRole('button', { name: 'Decirlo' })
  await button.click()
  // Until the person answers, a second tap asks for nothing more.
  await expect(button).toBeDisabled()
  await sheet.getByRole('button', { name: 'Cerrar' }).click()
  await expect(sheet).toBeHidden()
  // They say yes with the sheet already closed: the microphone is let go at once…
  await page.evaluate('window.microphone.allow()')
  await expect.poll(() => microphone(page)).toEqual({ asked: 1, released: 1 })
  // …and half a minute later nothing has been sent.
  await page.clock.runFor(40_000)
  expect(api.sent('POST /api/assistant')).toEqual([])
})

test('stops by itself after half a minute and sends what was said', async ({ page }) => {
  await fakeMicrophone(page)
  const api = await mockApi(page, {
    ...LISTENS,
    'POST /api/assistant': { reply: 'Vale.', changes: [], conversation: null, heard: 'Hola' },
  })
  await page.clock.install({ time: NOW })
  const sheet = await openSheet(page)
  await sheet.getByRole('button', { name: 'Decirlo' }).click()
  await expect(sheet.getByText('Grabando…')).toBeVisible()
  await page.clock.runFor(29_000)
  expect(api.sent('POST /api/assistant')).toEqual([])
  await page.clock.runFor(2_000)
  await expect(sheet.getByText('He entendido: «Hola»')).toBeVisible()
  expect(api.sent('POST /api/assistant')).toEqual([{ audio: VOZ, conversation: null }])
  expect(await microphone(page)).toEqual({ asked: 1, released: 1 })
})

test('a microphone that goes away by itself ends the recording and sends it', async ({ page }) => {
  await fakeMicrophone(page)
  const api = await mockApi(page, {
    ...LISTENS,
    'POST /api/assistant': { reply: 'Vale.', changes: [], conversation: null, heard: 'Hola' },
  })
  const sheet = await openSheet(page)
  await sheet.getByRole('button', { name: 'Decirlo' }).click()
  await expect(sheet.getByText('Grabando…')).toBeVisible()
  await page.evaluate('window.unplugMicrophone()')
  await expect(sheet.getByText('Grabando…')).toBeHidden()
  await expect(sheet.getByRole('button', { name: 'Decirlo' })).toBeEnabled()
  await expect
    .poll(() => api.sent('POST /api/assistant'))
    .toEqual([{ audio: VOZ, conversation: null }])
})

test('a tap too short to record anything sends nothing and says so', async ({ page }) => {
  await fakeMicrophone(page, { silent: true })
  const api = await mockApi(page, LISTENS)
  const sheet = await openSheet(page)
  await sheet.getByRole('button', { name: 'Decirlo' }).click()
  await sheet.getByRole('button', { name: 'Parar y enviar' }).click()
  await expect(sheet.getByText('No se ha podido grabar. Puedes escribirlo.')).toBeVisible()
  await expect(sheet.getByRole('button', { name: 'Decirlo' })).toBeEnabled()
  expect(api.sent('POST /api/assistant')).toEqual([])
})

test('while it records, nothing else can be sent', async ({ page }) => {
  await fakeMicrophone(page)
  await mockApi(page, LISTENS)
  const sheet = await openSheet(page)
  await sheet.getByLabel('Dime qué apunto').fill('12 euros en la frutería')
  const send = sheet.getByRole('button', { name: 'Enviar', exact: true })
  await expect(send).toBeEnabled()
  await sheet.getByRole('button', { name: 'Decirlo' }).click()
  await expect(sheet.getByText('Grabando…')).toBeVisible()
  await expect(send).toBeDisabled()
})

test('a recording said without a connection is not saved, and it says so', async ({ page }) => {
  await fakeMicrophone(page)
  const api = await mockApi(page, LISTENS)
  const sheet = await openSheet(page)
  await sheet.getByRole('button', { name: 'Decirlo' }).click()
  await api.offline(true)
  await sheet.getByRole('button', { name: 'Parar y enviar' }).click()
  await expect(page.getByText('Sin conexión: no se ha guardado.')).toBeVisible()
  await expect(sheet.getByRole('button', { name: 'Decirlo' })).toBeEnabled()
  expect(await microphone(page)).toEqual({ asked: 1, released: 1 })
})

test('has no microphone when the assistant does not listen, or the browser cannot record', async ({
  page,
}) => {
  await fakeMicrophone(page)
  const api = await mockApi(page, ENABLED) // It reads, and does not listen.
  const sheet = await openSheet(page)
  await expect(sheet.getByLabel('Dime qué apunto')).toBeVisible()
  await expect(sheet.getByRole('button', { name: 'Decirlo' })).toBeHidden()

  // It listens, but this browser has no recorder.
  api.answer('GET /api/assistant', { enabled: true, voice: true })
  await page.addInitScript(() => Object.assign(window, { MediaRecorder: undefined }))
  await page.reload()
  await page.getByRole('button', { name: 'Añadir' }).first().click()
  await expect(sheet.getByLabel('Dime qué apunto')).toBeVisible()
  await expect(sheet.getByRole('button', { name: 'Decirlo' })).toBeHidden()
})

test("records with the browser's own recorder", async ({ page }) => {
  // No stand-in here: the browser's recorder, on the made-up microphone the tests' browser has.
  const api = await mockApi(page, {
    ...LISTENS,
    'POST /api/assistant': { reply: 'Vale.', changes: [], conversation: null, heard: 'Un tono' },
  })
  const sheet = await openSheet(page)
  await sheet.getByRole('button', { name: 'Decirlo' }).click()
  await expect(sheet.getByText('Grabando…')).toBeVisible()
  await page.waitForTimeout(700)
  await sheet.getByRole('button', { name: 'Parar y enviar' }).click()
  await expect(sheet.getByText('He entendido: «Un tono»')).toBeVisible()

  const [sent] = api.sent('POST /api/assistant') as [
    { audio: { data: string; media_type: string }; conversation: null },
  ]
  expect(sent.audio.media_type).toMatch(/^audio\/(webm|mp4)/)
  // A recording, not a stub's three bytes, and whole base64.
  expect(sent.audio.data.length).toBeGreaterThan(400)
  expect(sent.audio.data).toMatch(/^[A-Za-z0-9+/]+={0,2}$/)
})
