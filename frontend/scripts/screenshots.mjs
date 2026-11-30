// The screenshots in the README and the docs: `make screenshots`.
//
// They show the local demo account (`make demo`: made-up data), never a real one. The script
// signs in to the visor that `make dev` serves and saves each screen, on a phone and on a wide
// screen, in light and dark, to docs/screenshots/.
import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

import { chromium } from '@playwright/test'

// Not ENVER_URL: in a cloud session that names the owner's own app, which is never photographed.
const BASE = process.env.ENVER_SCREENSHOTS_URL ?? 'http://localhost:5173'
// The demo account of scripts/demo.sh: public, local only.
const EMAIL = process.env.ENVER_DEMO_EMAIL ?? 'demo@example.com'
const PASSWORD = process.env.ENVER_DEMO_PASSWORD ?? 'enver-demo-local'
const OUT = fileURLToPath(new URL('../../docs/screenshots/', import.meta.url))

const PHONE = { width: 390, height: 844 }
const WIDE = { width: 1280, height: 820 }

/** Each screen: its file name, its path, and where to take it. */
const SHOTS = [
  { name: 'hoy', path: '/', phone: true, wide: true, dark: true },
  { name: 'agenda', path: '/agenda', phone: true },
  { name: 'deporte', path: '/deporte', phone: true },
  { name: 'cuerpo', path: '/deporte?v=cuerpo', phone: true },
  { name: 'menu', path: '/comida', phone: true, wide: true },
  { name: 'compra', path: '/comida?v=compra', phone: true },
  { name: 'dinero', path: '/dinero', phone: true, wide: true },
  { name: 'patrimonio', path: '/dinero?v=patrimonio', phone: true },
]

async function capture(browser, { viewport, colorScheme, suffix, shots }) {
  const context = await browser.newContext({
    viewport,
    colorScheme,
    deviceScaleFactor: 2,
    locale: 'es-ES',
    timezoneId: 'Europe/Madrid',
  })
  const page = await context.newPage()
  // Mid-morning, so the day line shows some stops behind and some ahead.
  const morning = new Date()
  morning.setHours(10, 30, 0, 0)
  await page.clock.setFixedTime(morning)
  await page.goto(BASE)
  await page.getByLabel('Correo').fill(EMAIL)
  await page.getByLabel('Contraseña').fill(PASSWORD)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await page.getByRole('navigation', { name: 'Secciones' }).first().waitFor()
  for (const shot of shots) {
    await page.goto(BASE + shot.path)
    await page.waitForLoadState('networkidle')
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: `${OUT}${shot.name}-${suffix}.png` })
  }
  await context.close()
}

await mkdir(OUT, { recursive: true })
// Where Playwright cannot download its own browser (a cloud coding session), ENVER_CHROME_PATH
// names a Chrome that is already installed, as in playwright.config.ts.
const browser = await chromium.launch(
  process.env.ENVER_CHROME_PATH ? { executablePath: process.env.ENVER_CHROME_PATH } : {},
)
try {
  await capture(browser, {
    viewport: PHONE,
    colorScheme: 'light',
    suffix: 'movil',
    shots: SHOTS.filter((shot) => shot.phone),
  })
  await capture(browser, {
    viewport: WIDE,
    colorScheme: 'light',
    suffix: 'escritorio',
    shots: SHOTS.filter((shot) => shot.wide),
  })
  await capture(browser, {
    viewport: PHONE,
    colorScheme: 'dark',
    suffix: 'movil-oscuro',
    shots: SHOTS.filter((shot) => shot.dark),
  })
} finally {
  await browser.close()
}
console.log(`Saved the screenshots to ${OUT}`)
