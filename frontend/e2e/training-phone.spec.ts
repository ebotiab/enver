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
      // Once per rest, also after moving it or reloading.
      await expect(button).toHaveCount(0)
      await screen.getByRole('button', { name: '+15 s' }).click()
      await expect(button).toHaveCount(0)
      await page.reload()
      await expect(screen.getByRole('timer', { name: /^Descanso/ })).toBeVisible()
      await expect(button).toHaveCount(0)
    })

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

      // Turned off, nothing more.
      await page.goto('/ajustes')
      await page.getByLabel('Usar el temporizador del iPhone').uncheck()
      await page.goto('/deporte?entreno=1')
      await screen.getByRole('button', { name: 'Marcar serie 3' }).click()
      await expect(screen.getByRole('timer')).toBeVisible()
      expect((await device(page)).opened).toHaveLength(0)
    })
  })
})
