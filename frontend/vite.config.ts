import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { transformWithOxc, type HtmlTagDescriptor, type Plugin } from 'vite'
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

/**
 * The service worker (src/sw.ts), written to /sw.js once the build is on disk. It is not part of
 * the app's bundle: it gets the list of the build's files to keep on the device, which only
 * exists when the build is finished, and it must be one script with no imports.
 *
 * It keeps what the app needs to run (the page, `assets/` and the mark), not the pictures a
 * phone only reads when installing. The version is a hash of the page and the list: a phone
 * downloads the app again only when the build changed, and then only the files that did.
 */
function serviceWorker(): Plugin {
  let out = ''
  return {
    name: 'enver-service-worker',
    apply: 'build',
    configResolved(config) {
      out = join(config.root, config.build.outDir)
    },
    writeBundle: {
      order: 'post',
      async handler() {
        const assets = readdirSync(join(out, 'assets'), { recursive: true, withFileTypes: true })
          .filter((entry) => entry.isFile())
          .map((entry) =>
            join(entry.parentPath, entry.name).slice(out.length).replaceAll('\\', '/'),
          )
        const files = [...assets, '/icon.svg'].toSorted()
        const page = readFileSync(join(out, 'index.html'), 'utf8')
        const entries = assets.filter((file) => page.includes(file)).toSorted()
        if (entries.length === 0) throw new Error("index.html names none of the build's files.")
        // Files under assets/ carry their content in their name; the mark does not.
        const version = createHash('sha256')
          .update(page)
          .update(files.join('\n'))
          .update(readFileSync(join(out, 'icon.svg')))
          .digest('hex')
          .slice(0, 16)

        // A JSON text as a string literal, in place of the quoted placeholder.
        const literal = (value: unknown) => JSON.stringify(JSON.stringify(value))
        const source = readFileSync(new URL('./src/sw.ts', import.meta.url), 'utf8')
          // Functions, so that a `$` in a file name is not read as a replacement pattern.
          .replace("'__ENVER_SW_VERSION__'", () => JSON.stringify(version))
          .replace("'__ENVER_SW_FILES__'", () => literal(files))
          .replace("'__ENVER_SW_ENTRIES__'", () => literal(entries))
        if (source.includes('__ENVER_SW_'))
          throw new Error('src/sw.ts has an unfilled placeholder.')
        const { code } = await transformWithOxc(source, 'sw.ts', { sourcemap: false })
        // A browser runs it as a classic script: a module statement would stop it from loading.
        if (/^\s*(import|export)\b/m.test(code)) {
          throw new Error('src/sw.ts must be self-contained: no imports or exports.')
        }
        writeFileSync(join(out, 'sw.js'), code)
      },
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), startupImages(), serviceWorker()],
  server: {
    port: Number(process.env.WEB_PORT ?? 5173),
    proxy: { '/api': { target: apiTarget, changeOrigin: true } },
  },
  // Vercel gives the environment and the commit at build time; the visor reports errors with them
  // (src/telemetry.ts). Outside Vercel they are empty.
  define: {
    'import.meta.env.VITE_ENVIRONMENT': JSON.stringify(process.env.VERCEL_ENV ?? ''),
    'import.meta.env.VITE_COMMIT': JSON.stringify(process.env.VERCEL_GIT_COMMIT_SHA ?? ''),
    // The shape of the API the visor was built with: a copy of the data kept on a device with
    // another shape is not used (src/offline/device.ts).
    'import.meta.env.VITE_SCHEMA': JSON.stringify(
      createHash('sha256')
        .update(readFileSync(new URL('./src/api/schema.d.ts', import.meta.url)))
        .digest('hex')
        .slice(0, 12),
    ),
  },
  // Unit tests (Vitest): plain logic next to the code, `*.test.ts`. Browser tests live in e2e/.
  test: { include: ['src/**/*.test.{ts,tsx}'], environment: 'node' },
})
