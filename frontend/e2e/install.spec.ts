import { expect, test, type APIRequestContext } from '@playwright/test'

// What a phone needs to install the visor as an app: every icon and start-up image that the
// manifest and index.html name exists, as a PNG of the size it is declared with. A phone
// ignores a picture of the wrong size without saying so. `make icons` draws them.

/** The width and height of a PNG served at `path`, read from its header. */
async function pngSize(request: APIRequestContext, path: string) {
  const response = await request.get(path)
  expect(response.ok(), path).toBe(true)
  expect(response.headers()['content-type'], path).toBe('image/png')
  const bytes = await response.body()
  expect(bytes.subarray(1, 4).toString('latin1'), path).toBe('PNG')
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) }
}

/** The attributes of each `<link rel="…">` of the page. */
function links(html: string, rel: string): Record<string, string>[] {
  return [...html.matchAll(/<link\b[^>]*>/g)]
    .map(([tag]) =>
      Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]])),
    )
    .filter((attrs) => attrs.rel === rel)
}

test('the manifest names PNG icons that exist with their size', async ({ request }) => {
  const manifest = await (await request.get('/manifest.webmanifest')).json()
  expect(manifest).toMatchObject({ display: 'standalone', start_url: '/', scope: '/' })
  const pngs = manifest.icons.filter((icon: { type: string }) => icon.type === 'image/png')
  expect(
    pngs.map((icon: { sizes: string; purpose: string }) => `${icon.sizes} ${icon.purpose}`),
  ).toEqual(['192x192 any', '512x512 any', '512x512 maskable'])
  for (const icon of pngs) {
    const [width, height] = icon.sizes.split('x').map(Number)
    expect(await pngSize(request, icon.src), icon.src).toEqual({ width, height })
  }
})

test('the page names an iPhone icon and start-up images that exist with their size', async ({
  request,
}) => {
  const html = await (await request.get('/')).text()
  const [touchIcon] = links(html, 'apple-touch-icon')
  expect(await pngSize(request, touchIcon!.href!)).toEqual({ width: 180, height: 180 })

  const images = links(html, 'apple-touch-startup-image')
  // Light and dark for each screen.
  expect(images.length).toBeGreaterThanOrEqual(2)
  expect(images.length % 2).toBe(0)
  for (const { media, href } of images) {
    const number = (name: string) => Number(new RegExp(`${name}: (\\d+)`).exec(media!)![1])
    const ratio = number('-webkit-device-pixel-ratio')
    expect(await pngSize(request, href!), href).toEqual({
      width: number('device-width') * ratio,
      height: number('device-height') * ratio,
    })
  }
})
