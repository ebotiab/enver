import { expect, test } from '@playwright/test'

import { mockApi } from './api.ts'
import {
  aboveBar,
  catalog,
  device,
  gym,
  IPHONE,
  later,
  open,
  plank,
  press,
  progress,
  recordDevice,
  wake,
} from './guided.ts'

// The iPhone's own timer, started through a shortcut of the Shortcuts app: from the tap that ticks a
// set, or from a button in the rest after a set by time (whose end is not a tap). The navigation to
// shortcuts:// is recorded, never followed.

/** The setting turned on, as Ajustes keeps it on the device. */
const ON = `localStorage.setItem('enver:temporizador-iphone', '{"on":true,"name":"Descanso Enver"}')`

test.describe('the iPhone timer', () => {
  test('is not offered in a browser that is not an iPhone or an iPad', async ({ page }) => {
    await mockApi(page)
    await page.goto('/ajustes')
    await expect(page.getByRole('heading', { name: 'Tu perfil' })).toBeVisible()
    await expect(page.getByText('Temporizador del iPhone')).toHaveCount(0)
    await expect(page.getByLabel('Usar el temporizador del iPhone')).toHaveCount(0)
  })

  test('opens nothing elsewhere, even with the setting kept on', async ({ page }) => {
    await recordDevice(page)
    await page.addInitScript(ON)
    const screen = await open(page)
    await screen.getByRole('button', { name: 'Marcar serie 1' }).click()
    await expect(screen.getByRole('timer')).toBeVisible()
    expect((await device(page)).opened).toEqual([])
  })

  test('offers nothing after a set by time elsewhere, even with the setting on', async ({
    page,
  }) => {
    await recordDevice(page)
    await page.addInitScript(ON)
    const screen = await open(page, { ...gym, exercises: [plank, press] })
    await screen.getByRole('button', { name: 'Empezar', exact: true }).click()
    await wake(page, later(30))
    await expect(screen.getByRole('timer', { name: 'Descanso: quedan 0:20' })).toBeVisible()
    await expect(screen.getByRole('button', { name: 'Temporizador del iPhone' })).toHaveCount(0)
    expect((await device(page)).opened).toEqual([])
  })

  test.describe('on an iPhone', () => {
    test.use({ userAgent: IPHONE })

    test('offers it in the rest after a set by time, with what is left, once', async ({ page }) => {
      await recordDevice(page)
      await page.addInitScript(ON)
      await page.setViewportSize({ width: 375, height: 667 })
      const screen = await open(page, { ...gym, exercises: [plank, press] })
      const button = screen.getByRole('button', { name: 'Temporizador del iPhone' })
      // Before the set and while it counts: nothing new, and «Empezar» opens nothing.
      await expect(screen.getByRole('img', { name: 'Serie 1: 0:30' })).toBeVisible()
      await expect(button).toHaveCount(0)
      await screen.getByRole('button', { name: 'Empezar', exact: true }).click()
      await expect(screen.getByRole('timer', { name: 'Serie 1: quedan 0:30' })).toBeVisible()
      await expect(button).toHaveCount(0)
      expect((await device(page)).opened).toEqual([])

      // The set ticks itself and its rest starts: the button is there, in sight, big enough,
      // and the next set stays above the bar.
      await wake(page, later(30))
      await expect(screen.getByRole('timer', { name: 'Descanso: quedan 0:20' })).toBeVisible()
      await expect(button).toBeInViewport({ ratio: 1 })
      const box = await button.boundingBox()
      expect(box?.height).toBeGreaterThanOrEqual(40)
      expect(box?.width).toBeGreaterThanOrEqual(40)
      await expect(button).not.toHaveText(/\S/)
      await aboveBar(screen, screen.getByRole('button', { name: 'Serie 2', exact: true }))
      expect((await device(page)).opened).toEqual([])

      await wake(page, later(36.4))
      await expect(screen.getByRole('timer', { name: 'Descanso: quedan 0:14' })).toBeVisible()
      await button.click()
      expect((await device(page)).opened).toEqual([
        'shortcuts://run-shortcut?name=Descanso%20Enver&input=text&text=14',
      ])
      // Once per rest, also after moving it or reloading: it stays, done, in its place.
      await expect(button).toBeDisabled()
      await screen.getByRole('button', { name: '+15 s' }).click()
      await expect(button).toBeDisabled()
      expect((await device(page)).opened).toHaveLength(1)
      await page.reload()
      await expect(screen.getByRole('timer', { name: /^Descanso/ })).toBeVisible()
      await expect(button).toBeDisabled()
    })

    for (const [width, height] of [
      [375, 667],
      [375, 553],
    ] as const) {
      test(`keeps «Saltar» in its place under the thumb, and offers it again in the next rest (${width}×${height})`, async ({
        page,
      }) => {
        await recordDevice(page)
        await page.addInitScript(ON)
        await page.setViewportSize({ width, height })
        const screen = await open(page, { ...gym, exercises: [plank, press] })
        const button = screen.getByRole('button', { name: 'Temporizador del iPhone' })
        const skip = screen.getByRole('button', { name: 'Saltar' })
        const bar = screen.locator('footer')
        await screen.getByRole('button', { name: 'Empezar', exact: true }).click()
        await wake(page, later(30))
        await expect(screen.getByRole('timer', { name: 'Descanso: quedan 0:20' })).toBeVisible()

        // Small, at the end of the row: the middle and the left of the row are «Saltar».
        const phone = (await button.boundingBox())!
        const before = (await skip.boundingBox())!
        expect(phone.width).toBeGreaterThanOrEqual(40)
        expect(phone.width).toBeLessThanOrEqual(56)
        expect(phone.height).toBeGreaterThanOrEqual(40)
        const row = { left: before.x, right: phone.x + phone.width }
        const middle = (row.left + row.right) / 2
        expect(before.x + before.width).toBeGreaterThan(middle)
        expect(phone.x).toBeGreaterThanOrEqual(before.x + before.width)
        const barWith = (await bar.boundingBox())!.height

        // Tapped twice in the same place: one shortcut, and the rest goes on.
        const at = { x: phone.x + phone.width / 2, y: phone.y + phone.height / 2 }
        await page.mouse.click(at.x, at.y)
        await page.mouse.click(at.x, at.y)
        await page.waitForTimeout(600)
        await page.mouse.click(at.x, at.y)
        expect((await device(page)).opened).toHaveLength(1)
        await expect(screen.getByRole('timer', { name: /^Descanso/ })).toBeVisible()
        expect(await skip.boundingBox()).toEqual(before)
        expect((await bar.boundingBox())!.height).toBe(barWith)

        // The next set by time: its rest offers it again.
        await skip.click()
        await screen.getByRole('button', { name: 'Empezar', exact: true }).click()
        await wake(page, later(65))
        await expect(screen.getByRole('timer', { name: /^Descanso/ })).toBeVisible()
        await expect(button).toBeEnabled()
        await button.click()
        expect((await device(page)).opened).toHaveLength(2)

        // A rest without it (started on the phone by the tick): the bar measures the same.
        await skip.click()
        await screen.getByRole('button', { name: 'Siguiente' }).click()
        await screen.getByRole('button', { name: 'Marcar serie 1' }).click()
        await expect(screen.getByRole('timer', { name: 'Descanso: quedan 1:30' })).toBeVisible()
        await expect(button).toHaveCount(0)
        expect((await bar.boundingBox())!.height).toBe(barWith)
      })
    }

    test('is not offered again in a rest the tick already started', async ({ page }) => {
      await recordDevice(page)
      await page.addInitScript(ON)
      const screen = await open(page)
      await screen.getByRole('button', { name: 'Marcar serie 1' }).click()
      await expect(screen.getByRole('timer', { name: 'Descanso: quedan 1:30' })).toBeVisible()
      expect((await device(page)).opened).toHaveLength(1)
      await expect(screen.getByRole('button', { name: 'Temporizador del iPhone' })).toHaveCount(0)
    })

    test('is not offered after a set by time with the setting off', async ({ page }) => {
      await recordDevice(page)
      const screen = await open(page, { ...gym, exercises: [plank, press] })
      await screen.getByRole('button', { name: 'Empezar', exact: true }).click()
      await wake(page, later(30))
      await expect(screen.getByRole('timer', { name: 'Descanso: quedan 0:20' })).toBeVisible()
      await expect(screen.getByRole('button', { name: 'Temporizador del iPhone' })).toHaveCount(0)
      expect((await device(page)).opened).toEqual([])
    })

    test('says next to the switch that each set opens Shortcuts and how to come back', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 375, height: 667 })
      await mockApi(page)
      await page.goto('/ajustes')
      const use = page.getByLabel('Usar el temporizador del iPhone')
      await expect(use).not.toBeChecked()
      const row = page.locator('label', { has: use })
      const hint = row.getByText('Abre Atajos', { exact: false })
      await expect(hint).toContainText('Suena con Enver fuera de pantalla')
      await expect(hint).toContainText('vuelve con «◀ Enver», arriba')
      // Short: two lines at most at 375 px, and few letters.
      expect((await hint.innerText()).length).toBeLessThanOrEqual(80)
      // Small text is 20 px a line: two lines are 40 px.
      expect((await hint.boundingBox())?.height).toBeLessThanOrEqual(42)
      expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(375)
    })

    test('is off until turned on, and then opens nothing either', async ({ page }) => {
      await recordDevice(page)
      const screen = await open(page)
      await screen.getByRole('button', { name: 'Marcar serie 1' }).click()
      await expect(screen.getByRole('timer')).toBeVisible()
      expect((await device(page)).opened).toEqual([])
    })

    test('guides in three steps, tries the shortcut and starts it on every rest', async ({
      page,
    }) => {
      await recordDevice(page)
      await mockApi(page, {
        'GET /api/routines': [gym],
        'GET /api/routines/1/progress': progress,
        'GET /api/exercises': catalog,
      })
      await page.goto('/ajustes')
      const use = page.getByLabel('Usar el temporizador del iPhone')
      await expect(use).not.toBeChecked()
      await expect(page.getByRole('list', { name: 'Cómo crear el atajo' })).toHaveCount(0)
      await use.check()
      const steps = page.getByRole('list', { name: 'Cómo crear el atajo' }).getByRole('listitem')
      await expect(steps).toHaveCount(3)
      await expect(steps.nth(0)).toContainText('Iniciar temporizador')
      await expect(steps.nth(2)).toContainText('Descanso Enver')
      // One sentence each.
      for (const step of await steps.all()) {
        expect((await step.innerText()).split('. ').length).toBe(1)
      }
      await page.getByLabel('Nombre del atajo').fill('Mi descanso')
      await expect(steps.nth(2)).toContainText('Mi descanso')
      await page.getByRole('button', { name: 'Probar' }).click()
      expect((await device(page)).opened).toEqual([
        'shortcuts://run-shortcut?name=Mi%20descanso&input=text&text=15',
      ])

      await page.goto('/deporte?entreno=1')
      const screen = page.getByRole('dialog', { name: 'Entreno: Fuerza A' })
      await screen.getByRole('button', { name: 'Marcar serie 1' }).click()
      await expect(screen.getByRole('timer', { name: 'Descanso: quedan 1:30' })).toBeVisible()
      // Ticking a set by its row does the same.
      await screen.getByRole('button', { name: '+15 s' }).click()
      await screen.getByRole('button', { name: 'Serie 2', exact: true }).click()
      expect((await device(page)).opened).toEqual([
        'shortcuts://run-shortcut?name=Mi%20descanso&input=text&text=90',
        'shortcuts://run-shortcut?name=Mi%20descanso&input=text&text=90',
      ])

      // Turned off, nothing more. Left with «Salir» first: a page opened in a running rest
      // goes back to the workout (#128).
      await screen.getByRole('button', { name: 'Salir' }).click()
      await expect(screen).toBeHidden()
      await page.goto('/ajustes')
      await page.getByLabel('Usar el temporizador del iPhone').uncheck()
      await page.goto('/deporte?entreno=1')
      await screen.getByRole('button', { name: 'Marcar serie 3' }).click()
      await expect(screen.getByRole('timer')).toBeVisible()
      expect((await device(page)).opened).toHaveLength(0)
    })
  })
})
