/**
 * pwa — the site's one installable app and its one service worker.
 *
 * salvageunion.io installs as one app, from one manifest
 * (`public/site.webmanifest`: id, scope and start URL `/`), and one worker at
 * `/sw.js` serves all of it: the reference's pages and the app under
 * `/build/` and `/campaigns/`. The worker is the Kith Framework's
 * (`kithtown/astro/sw`), written over the finished site by
 * `astro/build/serviceWorker.ts` with the settings here, so
 * `__tests__/pwa.test.ts` can assert the real values.
 *
 * ## What it keeps on install: both halves, so either opens offline
 *
 * The shell (`isShellFile`), fetched again by every build: the home page, the
 * app's shell, the offline page, the icons and the few unhashed scripts in
 * `public/`. The precache (`isPrecacheFile`): every chunk, stylesheet, font and
 * icon under `/assets/`, in a cache of the build's own. An installed app that
 * opens at `/` can switch to the app offline and back. HTML pages are NOT
 * kept on install (about a thousand would be a multi-megabyte install):
 * visited pages land in `PAGES_CACHE`, and an installed app fills it with
 * every page once per deploy (`src/runtime/offlineWarm.client.ts`).
 *
 * ## Navigations: the network first, always
 *
 * Neither half boots the build a returning visitor last saw:
 *
 * - **The app (`APP_ROOTS`)** is a single-page app booted by one page,
 *   `APP_SHELL`: the network's answer, with no time limit, or this build's
 *   shell when the network fails. No copy of an app page is kept from a visit,
 *   because one saved from the network can name a NEWER or an OLDER build's
 *   chunks than the precache holds; this build's shell is the only one
 *   guaranteed to match it.
 * - **Every other page** is pre-rendered: the network, or the saved copy when
 *   the network fails or is slower than `NAVIGATION_TIMEOUT_MS`. `/` is in the
 *   shell, so the installed app always opens. An unvisited page never
 *   resolves to another page's stale copy: offline it is answered with the
 *   offline page (`OFFLINE_PAGE`, `src/reference/pages/offline.page.tsx`),
 *   which says there is no saved copy and links the two places that do open.
 *   It is a fallback for a failed request only, never a saved page.
 *
 * ## Updates: wait while the app is open, take over otherwise
 *
 * A new build's worker installs, then waits while a window is open under
 * `APP_ROOTS` (`holdWhile`). An app tab is a long session, and activating
 * drops the old build's precache, the chunks it is still reading from; so the
 * new worker waits for that tab to move onto the new build at its next page
 * change (`src/lib/sw/softUpdate.ts`), which posts `skip-waiting`. With none
 * open it takes over at once, which keeps the precache on the build the
 * reference's pages are on: each of those is a full document load, and a
 * failed chunk reloads it once (`installChunkRecovery`).
 *
 * `astro/build/sw-lifecycle.js`, appended to the worker, keeps what the kit
 * does not know about this site's history: it rescues a window held by a
 * worker older than the lifecycle marker, takes Workbox's `SKIP_WAITING` from
 * a tab still on a Workbox-era build, and moves the Workbox-era caches over.
 */

import type { RoutedRequest, Strategy, WorkerConfig } from 'kithtown/astro/sw'
import { APP_BASE, GAMES_ROOT, RETIRED_ROOTS } from './lib/appBase'

/** The one web manifest, at the site's root; every page links it. */
export const SITE_MANIFEST = '/site.webmanifest'

/**
 * The one service worker: where it is served and what it controls, the whole
 * origin. The app (`lib/sw/register.ts`) and the reference pages
 * (`lib/sw/siteWorker.ts`) both register it here.
 */
export const SITE_WORKER = { url: '/sw.js', scope: '/' } as const

/** The prefix of every cache the worker keeps. */
const CACHE_PREFIX = 'su'

/**
 * The cache visited pages land in (the kit's `<prefix>-pages-v1`), and the one
 * the installed app's warm writes into (`src/runtime/offlineWarm.client.ts`).
 */
export const PAGES_CACHE = `${CACHE_PREFIX}-pages-v1`

/**
 * How long a page navigation waits for the network before a saved copy
 * answers. Long enough that a working connection always wins (Cloudflare
 * answers a static page in well under a second), short enough that bad table
 * wifi does not hold the reader on a blank screen.
 */
const NAVIGATION_TIMEOUT_MS = 3000

/** The folder the build writes its hashed files to (`build.assets`). */
export const HASHED_DIR = '/assets/'

/** The page every app address is booted by. */
export const APP_SHELL = `${APP_BASE}/`

/**
 * The offline page (`astro/pages/offline.astro`): what a page navigation gets
 * when the network fails and no copy is saved.
 */
export const OFFLINE_PAGE = '/offline/'

/** The pages fetched on every install: the home page, the app's shell, the offline page. */
export const SHELL_PAGES = ['/', APP_SHELL, OFFLINE_PAGE] as const

/** The app's roots: the builder, the Games and Play's retired roots. */
export const APP_ROOTS: readonly string[] = [APP_BASE, GAMES_ROOT, ...RETIRED_ROOTS]

/** What `routeInApp` reads as the app, as one pattern. */
export const APP_PATH = new RegExp(`^(${APP_ROOTS.join('|')})(/|$)`)

/**
 * The files outside `/assets/` kept in the shell, by their path from the built
 * site: the icons and logos every page draws, the manifest's icons, and the
 * unhashed scripts `public/` serves. Fetched again by every build, so a change
 * under the same name is never stale.
 */
const SHELL_FILE = /^(?!assets\/)(?!build\/)(?!sw\.js$)[^_][\w./-]*\.(js|css|woff2|svg|ico)$/
const SHELL_IMAGES = /^(Powered_by_Salvage_Black\.webp|web-app-manifest-[\w-]+\.png)$/

/** Whether a built file (`favicon.ico`) is kept in the shell. */
export const isShellFile = (file: string): boolean =>
  SHELL_FILE.test(file) || SHELL_IMAGES.test(file)

/**
 * Whether a built file (`assets/main.1a2b.js`) is precached: every hashed
 * script, stylesheet, font and icon, but the list projection of `actions`,
 * which nothing loads.
 */
export const isPrecacheFile = (file: string): boolean =>
  /^assets\/.+\.(js|css|woff2|svg|ico)$/.test(file) &&
  !/(^|\/)actions\.list\.generated-[^/]*\.js$/.test(file)

/**
 * The worker's routing, written into `/sw.js` as source: self-contained, so
 * it spells its paths out (`__tests__/pwa.test.ts` holds them to the ones
 * above). Navigations are pages (the app's are answered by `appShell`), the
 * hashed files are immutable, the search index (493 KB, fetched on the first
 * search; one deploy stale is fine) and the shell's own files are the saved
 * copy refreshed behind it, and the rest is left to the browser.
 */
export function strategyFor(request: RoutedRequest, origin: string): Strategy {
  if (request.method !== 'GET') return 'bypass'
  const url = new URL(request.url)
  if (url.origin !== origin) return 'bypass'
  // A Discord Activity launch is `/` with its frame's ids, answered with the app
  // (`worker/activityLaunch.ts`): kept under `/` it would replace the home page.
  if (
    url.pathname === '/' &&
    url.searchParams.has('frame_id') &&
    url.searchParams.has('instance_id')
  )
    return 'bypass'
  if (request.mode === 'navigate') return 'page'
  if (url.pathname.startsWith('/assets/')) return 'immutable'
  if (url.pathname === '/search-index.json') return 'refresh'
  const file = url.pathname.slice(1)
  if (
    /^(?!assets\/)(?!build\/)(?!sw\.js$)[^_][\w./-]*\.(js|css|woff2|svg|ico)$/.test(file) ||
    /^(Powered_by_Salvage_Black\.webp|web-app-manifest-[\w-]+\.png)$/.test(file)
  )
    return 'refresh'
  return 'bypass'
}

/** The worker's settings for one build: its version, shell and precache are read from the build. */
export function workerConfig(build: {
  version: string
  shellFiles: string[]
  precache: string[]
}): WorkerConfig {
  return {
    prefix: CACHE_PREFIX,
    version: build.version,
    shell: [...SHELL_PAGES, ...build.shellFiles],
    offline: OFFLINE_PAGE,
    apps: [...APP_ROOTS],
    appShell: APP_SHELL,
    holdWhile: [...APP_ROOTS],
    assets: HASHED_DIR,
    precache: build.precache,
    // The sitemap's every page, with room: the installed app's warm saves them all.
    maxPages: 2500,
    // Files kept across builds from visits; this build's precache is not counted.
    maxAssets: 600,
    maxData: 10,
    pageTimeout: NAVIGATION_TIMEOUT_MS,
    // A request on install may wait this long for an answer; a slow download is let finish.
    installTimeout: 30_000,
  }
}
