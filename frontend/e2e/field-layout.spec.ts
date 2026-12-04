import { expect, test } from '@playwright/test'

import { mockApi } from './api.ts'

// Safari on iOS gives an empty date or time field a width and a height of its own, so a field in a
// two-column row used to slide under its neighbour. Chromium does not show that, so besides the
// boxes the test reads the style that lets the control shrink (`ui/Field.tsx`).

const TABS = ['Tarea', 'Cita', 'Gasto', 'Entreno', 'Peso']
const SIZES = [
  { width: 320, height: 667 },
  { width: 375, height: 667 },
  { width: 390, height: 800 },
  { width: 1280, height: 800 },
]

for (const size of SIZES) {
  test(`date and time fields stay in their column at ${size.width} px`, async ({ page }) => {
    await page.setViewportSize(size)
    await mockApi(page)
    await page.goto('/')
    await page.getByRole('button', { name: 'Añadir' }).first().click()
    const sheet = page.getByRole('dialog', { name: 'Añadir' })

    for (const tab of TABS) {
      await sheet.getByRole('tab', { name: tab, exact: true }).click()
      const controls = sheet.locator('input:not([type=checkbox]):not([type=radio]), select')
      const count = await controls.count()
      const boxes = []
      for (let i = 0; i < count; i++) {
        const control = controls.nth(i)
        const box = await control.boundingBox()
        if (!box) continue
        const type = await control.getAttribute('type')
        const temporal = type === 'date' || type === 'time'
        if (temporal) {
          const style = await control.evaluate((element) => {
            const computed = getComputedStyle(element)
            return {
              minWidth: computed.minWidth,
              appearance: computed.appearance,
              parentMinWidth: getComputedStyle(element.parentElement!).minWidth,
            }
          })
          expect(style, `${tab}: ${type} field can shrink`).toEqual({
            minWidth: '0px',
            appearance: 'none',
            parentMinWidth: '0px',
          })
        }
        boxes.push({ box, temporal })
      }
      // Two controls on the same row never cross, and a date or time field is as tall as its
      // neighbour.
      for (const a of boxes) {
        for (const b of boxes) {
          if (a === b || b.box.x <= a.box.x) continue
          const sameRow = Math.abs(a.box.y - b.box.y) < a.box.height / 2
          if (!sameRow) continue
          expect(a.box.x + a.box.width, `${tab}: boxes cross`).toBeLessThanOrEqual(b.box.x + 0.5)
          if (a.temporal || b.temporal) {
            expect(Math.abs(a.box.height - b.box.height), `${tab}: same height`).toBeLessThan(1)
          }
        }
      }
      const sheetBox = (await sheet.boundingBox())!
      for (const { box } of boxes) {
        expect(box.x + box.width).toBeLessThanOrEqual(sheetBox.x + sheetBox.width + 0.5)
      }
    }
  })
}
