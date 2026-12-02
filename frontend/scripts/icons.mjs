// The PNG icons and the iPhone start-up images of the installed app: `make icons`.
//
// Everything is drawn from public/icon.svg, so the mark has one source. Run it again when the
// mark or the theme's paper colours change, or when scripts/splash.json gets a new screen, and
// commit the result: the files in public/ are what the manifest and index.html name
// (e2e/install.spec.ts checks that each one exists with the size it is declared with).
import { mkdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

import { chromium } from '@playwright/test'

const PUBLIC = fileURLToPath(new URL('../public/', import.meta.url))
const SCREENS = JSON.parse(await readFile(new URL('./splash.json', import.meta.url), 'utf8'))

const mark = await readFile(`${PUBLIC}icon.svg`, 'utf8')
// The same mark on a square that fills the picture: a phone crops an icon to its own shape
// (maskable, apple-touch-icon), and anything transparent would show as black on an iPhone.
const fullBleed = mark.replace(' rx="15"', '')
if (fullBleed === mark) throw new Error('public/icon.svg no longer has the corner this expects.')

// The paper of each theme (--paper in src/index.css), as in the theme-color tags of index.html.
const PAPER = { light: '#f3f4f8', dark: '#0f1122' }
// The mark on a start-up image, in CSS pixels: the size of an app icon on the home screen.
const SPLASH_MARK = 96

const browser = await chromium.launch(
  process.env.ENVER_CHROME_PATH ? { executablePath: process.env.ENVER_CHROME_PATH } : {},
)

/** Saves `svg` as a square PNG of `size` pixels. */
async function icon(name, svg, size) {
  const page = await browser.newPage({ viewport: { width: size, height: size } })
  await page.setContent(
    `<style>html,body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`,
  )
  await page.screenshot({ path: `${PUBLIC}${name}`, omitBackground: true })
  await page.close()
}

/** Saves the start-up image of one screen and theme: the mark in the middle of the paper. */
async function splash({ width, height, ratio }, scheme) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: ratio })
  await page.setContent(
    `<style>html,body{margin:0;height:100%}body{display:grid;place-items:center;` +
      `background:${PAPER[scheme]}}svg{width:${SPLASH_MARK}px;height:${SPLASH_MARK}px}</style>${mark}`,
  )
  const name = `splash/${width * ratio}x${height * ratio}-${scheme}.png`
  await page.screenshot({ path: `${PUBLIC}${name}` })
  await page.close()
}

try {
  await mkdir(`${PUBLIC}splash`, { recursive: true })
  await icon('icon-192.png', mark, 192)
  await icon('icon-512.png', mark, 512)
  await icon('icon-maskable-512.png', fullBleed, 512)
  await icon('apple-touch-icon.png', fullBleed, 180)
  for (const screen of SCREENS) {
    await splash(screen, 'light')
    await splash(screen, 'dark')
  }
} finally {
  await browser.close()
}
console.log(`Saved the icons and ${SCREENS.length * 2} start-up images to ${PUBLIC}`)
