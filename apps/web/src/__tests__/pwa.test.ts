/**
 * The one service worker's settings (`../pwa.ts`), asserted directly. The kit
 * runs the worker itself under its own tests; `astro/build/__tests__/serviceWorker.test.ts`
 * writes it over a built site.
 */

import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { APP_BASE, appPath, GAMES_ROOT, RETIRED_ROOTS, routeInApp } from '../lib/appBase'
import {
  APP_PATH,
  APP_ROOTS,
  APP_SHELL,
  HASHED_DIR,
  isPrecacheFile,
  isShellFile,
  OFFLINE_PAGE,
  PAGES_CACHE,
  SHELL_PAGES,
  SITE_MANIFEST,
  strategyFor,
  workerConfig,
} from '../pwa'

const ORIGIN = 'https://salvageunion.io'

const strategy = (path: string, mode = 'no-cors', method = 'GET') =>
  strategyFor({ url: `${ORIGIN}${path}`, method, mode }, ORIGIN)

const config = workerConfig({
  version: 'v',
  shellFiles: ['/favicon.ico'],
  precache: ['/assets/main.1a.js'],
})

describe('the app paths', () => {
  test.each([
    APP_BASE,
    appPath('/'),
    appPath('/pilots/x'),
    GAMES_ROOT,
    appPath('/campaigns/x'),
    ...RETIRED_ROOTS,
    '/games/invite/x',
    '/gamesroom/',
    '/',
    '/chassis/',
    '/builder/',
    '/playbook/',
  ])('%s is the app exactly where routeInApp says so', (path) => {
    expect(APP_PATH.test(path)).toBe(routeInApp(path) !== null)
  })

  test('are the apps the worker boots from the one shell, and holds updates for', () => {
    expect(config.apps).toEqual([...APP_ROOTS])
    expect(config.holdWhile).toEqual([...APP_ROOTS])
    expect(config.appShell).toBe(APP_SHELL)
    expect(APP_SHELL).toBe(`${APP_BASE}/`)
  })
})

describe('navigations', () => {
  test.each(['/chassis/', '/buildings/', '/', appPath('/pilots/x'), GAMES_ROOT])(
    '%s is a page: the network first',
    (path) => {
      expect(strategy(path, 'navigate')).toBe('page')
    }
  )

  test('a saved page answers after the timeout, into the cache the warm fills', () => {
    expect(config.pageTimeout).toBe(3000)
    expect(PAGES_CACHE).toBe(`${config.prefix}-pages-v1`)
  })

  test('the offline page answers what has no copy, and is kept on install', () => {
    expect(config.offline).toBe(OFFLINE_PAGE)
    expect(config.shell).toContain(OFFLINE_PAGE)
  })

  test('both halves are kept on install, so either opens offline from the other', () => {
    expect(config.shell.slice(0, SHELL_PAGES.length)).toEqual(['/', APP_SHELL, OFFLINE_PAGE])
  })

  test('a Discord Activity launch at / is left to the browser, never kept as the home page', () => {
    expect(strategy('/?frame_id=1&instance_id=2', 'navigate')).toBe('bypass')
    expect(strategy('/?utm_source=x', 'navigate')).toBe('page')
  })

  test('a write or another origin is left to the browser', () => {
    expect(strategy('/chassis/', 'navigate', 'POST')).toBe('bypass')
    expect(
      strategyFor({ url: 'https://x.example/', method: 'GET', mode: 'navigate' }, ORIGIN)
    ).toBe('bypass')
  })
})

describe('files', () => {
  test('hashed files are the cache first', () => {
    expect(config.assets).toBe(HASHED_DIR)
    expect(strategy('/assets/main.1a.js')).toBe('immutable')
    expect(strategy('/assets/fonts/1a2b3c4d5e6f.woff2')).toBe('immutable')
  })

  test('the search index is the saved copy, refreshed behind it, so search works offline', () => {
    expect(strategy('/search-index.json', 'cors')).toBe('refresh')
  })

  test.each([
    'favicon.ico',
    'favicons/su/favicon.svg',
    'logos/su-cargo-dark.svg',
    'about-lightbox.js',
    'greembeem/toast.js',
    'Powered_by_Salvage_Black.webp',
    'web-app-manifest-192x192.png',
    'web-app-manifest-maskable-512x512.png',
  ])('%s is kept in the shell and served from it', (file) => {
    expect(isShellFile(file)).toBe(true)
    expect(strategy(`/${file}`)).toBe('refresh')
  })

  test.each([
    'sw.js',
    'build/sw.js',
    'og-image.png',
    '_headers',
    'chassis/mule/index.html',
    'assets/main.1a.js',
    'api/v1/chassis.json',
  ])('%s is not in the shell, and not served from it', (file) => {
    expect(isShellFile(file)).toBe(false)
    if (!file.startsWith('assets/')) expect(strategy(`/${file}`)).toBe('bypass')
  })

  test('the precache holds every hashed chunk, stylesheet, font and icon', () => {
    expect(isPrecacheFile('assets/islands-DEADBEEF.js')).toBe(true)
    expect(isPrecacheFile('assets/base-DEADBEEF.css')).toBe(true)
    expect(isPrecacheFile('assets/fonts/1a2b3c4d5e6f.woff2')).toBe(true)
    expect(isPrecacheFile('assets/icon.1a.svg')).toBe(true)
  })

  test('and no page, image or list projection nothing loads', () => {
    expect(isPrecacheFile('assets/actions.list.generated-DEADBEEF.js')).toBe(false)
    expect(isPrecacheFile('assets/photo.1a.png')).toBe(false)
    expect(isPrecacheFile('build/index.html')).toBe(false)
    expect(isPrecacheFile('about-lightbox.js')).toBe(false)
  })
})

describe('the one install', () => {
  const manifest = JSON.parse(
    readFileSync(join(import.meta.dir, '../../public/site.webmanifest'), 'utf8')
  )

  test('is the whole site, opening at its home page', () => {
    expect(manifest).toMatchObject({ id: '/', start_url: '/', scope: '/' })
    expect(manifest.name).toBe('SalvageUnion.io')
  })

  test('is linked from the same address every page names', () => {
    expect(SITE_MANIFEST).toBe('/site.webmanifest')
  })

  type Image = { src: string; sizes: string; type: string; form_factor?: string }
  const PUBLIC = join(import.meta.dir, '../../public')

  /** A PNG's own width and height, from its IHDR chunk. */
  const pngSize = (src: string) => {
    const file = readFileSync(join(PUBLIC, src))
    expect(file.subarray(1, 4).toString('latin1')).toBe('PNG')
    return `${file.readUInt32BE(16)}x${file.readUInt32BE(20)}`
  }

  const images: Image[] = [
    ...manifest.icons,
    ...manifest.screenshots,
    ...manifest.shortcuts.flatMap((shortcut: { icons: Image[] }) => shortcut.icons),
  ]

  test.each(images.map((image) => [image.src, image] as const))(
    '%s is a PNG of the size the manifest declares',
    (_src, image) => {
      expect(image.type).toBe('image/png')
      expect(pngSize(image.src)).toBe(image.sizes)
    }
  )

  test('has what a browser needs to offer it: both icon sizes, plain and maskable', () => {
    for (const purpose of ['any', 'maskable']) {
      const sizes = manifest.icons
        .filter((icon: { purpose: string }) => icon.purpose === purpose)
        .map((icon: Image) => icon.sizes)
      expect(sizes).toEqual(['192x192', '512x512'])
    }
    expect(manifest.display).toBe('standalone')
    expect(manifest.lang).toBe('en')
  })

  test.each(['wide', 'narrow'])(
    'has %s screenshots the fuller install dialog accepts, all one shape',
    (form) => {
      const shots = manifest.screenshots.filter((shot: Image) => shot.form_factor === form)
      expect(shots.length).toBeGreaterThanOrEqual(1)
      const shapes = shots.map((shot: Image) => {
        const [width = 0, height = 0] = shot.sizes.split('x').map(Number)
        // Chrome's limits: each side 320 to 3840 px, the long side at most 2.3 times the short.
        expect(Math.min(width, height)).toBeGreaterThanOrEqual(320)
        expect(Math.max(width, height)).toBeLessThanOrEqual(3840)
        expect(Math.max(width, height) / Math.min(width, height)).toBeLessThanOrEqual(2.3)
        expect(width > height).toBe(form === 'wide')
        return width / height
      })
      expect(new Set(shapes).size).toBe(1)
    }
  )

  test('every screenshot says what it shows', () => {
    for (const shot of manifest.screenshots) expect(shot.label.length).toBeGreaterThan(0)
  })

  test("its shortcuts are the Union bar's three tabs, by its names", () => {
    // The same three pairs `shell/__tests__/unionBar.test.ts` holds the bar to.
    expect(manifest.shortcuts.map((s: { name: string; url: string }) => [s.name, s.url])).toEqual([
      ['Reference', '/reference/'],
      ['Builder', '/build/'],
      ['Campaigns', '/campaigns/'],
    ])
    for (const { url } of manifest.shortcuts) expect(url.startsWith(manifest.scope)).toBe(true)
  })

  test('the screenshots are not kept on install: only the install dialog reads them', () => {
    for (const shot of manifest.screenshots) {
      expect(isShellFile(shot.src.slice(1))).toBe(false)
      expect(isPrecacheFile(shot.src.slice(1))).toBe(false)
    }
  })

  test('its icons are kept on install', () => {
    for (const icon of manifest.icons) expect(isShellFile(icon.src.slice(1))).toBe(true)
  })
})
