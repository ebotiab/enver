import { readFileSync } from 'node:fs'

import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import type { HtmlTagDescriptor, Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

// In development /api goes to the local API (`make dev` starts it on API_PORT, 8000 by default).
const apiTarget = process.env.API_PROXY ?? `http://127.0.0.1:${process.env.API_PORT ?? 8000}`

type Screen = { width: number; height: number; ratio: number }

/**
 * The start-up images of the app installed on an iPhone, as <link> tags in index.html. An iPhone
 * only takes an image made for exactly its screen, so there is one per screen size and theme:
 * the screens are listed in scripts/splash.json and `make icons` draws the images from the same
 * list (public/splash/).
 */
function startupImages(): Plugin {
  const screens = JSON.parse(
    readFileSync(new URL('./scripts/splash.json', import.meta.url), 'utf8'),
  ) as Screen[]
  const tags: HtmlTagDescriptor[] = screens.flatMap(({ width, height, ratio }) =>
    ['light', 'dark'].map((scheme) => ({
      tag: 'link',
      injectTo: 'head',
      attrs: {
        rel: 'apple-touch-startup-image',
        media:
          `screen and (device-width: ${width}px) and (device-height: ${height}px)` +
          ` and (-webkit-device-pixel-ratio: ${ratio}) and (orientation: portrait)` +
          ` and (prefers-color-scheme: ${scheme})`,
        href: `/splash/${width * ratio}x${height * ratio}-${scheme}.png`,
      },
    })),
  )
  return { name: 'enver-startup-images', transformIndexHtml: () => tags }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), startupImages()],
  server: {
    port: Number(process.env.WEB_PORT ?? 5173),
    proxy: { '/api': { target: apiTarget, changeOrigin: true } },
  },
  // Vercel gives the environment and the commit at build time; the visor reports errors with them
  // (src/telemetry.ts). Outside Vercel they are empty.
  define: {
    'import.meta.env.VITE_ENVIRONMENT': JSON.stringify(process.env.VERCEL_ENV ?? ''),
    'import.meta.env.VITE_COMMIT': JSON.stringify(process.env.VERCEL_GIT_COMMIT_SHA ?? ''),
  },
  // Unit tests (Vitest): plain logic next to the code, `*.test.ts`. Browser tests live in e2e/.
  test: { include: ['src/**/*.test.{ts,tsx}'], environment: 'node' },
})
