/**
 * The app's registration of the site's one worker (`SITE_WORKER` in
 * `src/pwa.ts`, the Kith Framework's worker; the reference pages register it
 * through `siteWorker.ts`), and how a tab moves onto a new build.
 *
 * ---------------------------------------------------------------------------
 * WHY A NEW WORKER WAITS INSTEAD OF TAKING OVER
 *
 * A new build's worker installs, then waits while an app tab is open
 * (`holdWhile` in `src/pwa.ts`): taking over would delete the old build's
 * precache, the chunks that tab still resolves its code-split routes against.
 * The update lands when this page asks for it (`reloadOntoNewBuild`: post
 * `skip-waiting`, then reload on `controllerchange`) or when every tab has
 * closed. A tab that sees a new build, whether its own update check installed
 * it or another tab activated it, is told through `onNewBuild` and moves at its
 * own next page change (`softUpdate.ts`); without `onNewBuild`, another tab's
 * activation reloads it.
 *
 * ---------------------------------------------------------------------------
 * WHO ASKS: THE BACKEND'S BUILD FLOOR
 *
 * The worker sends every navigation to the network, so a page load already
 * boots the deployed build; the waiting worker only brings the precache up to
 * date. The tab that runs an old build is the one that stays open across a
 * deploy, and an installed PWA that is never closed.
 *
 * A deploy that breaks an open tab raises the build floor
 * (`lib/connection/buildFloorStamp.ts`, raised by hand). A tab whose bundle is below it
 * stops writing at once. As soon as the Worker serves a different shell
 * (`serverBootsAnotherBuild`), the tab reloads through `reloadOntoNewBuild`.
 * `src/lib/connection/buildFloor.ts` owns that loop.
 * `keepCheckingForUpdates` asks for a new worker on registration, whenever the
 * tab becomes visible and hourly, so the matching precache is usually already
 * installed and waiting when the floor moves.
 */

import { SITE_WORKER } from '../../pwa'
import { appPath } from '../appBase'
import { captureException } from '../observability'

export type RegisterOptions = {
  /**
   * The path of the chunk this page booted from — main.tsx passes
   * `new URL(import.meta.url).pathname`. Its content hash names the build, so
   * finding it in the server's current shell means the server still boots this
   * page's build (see `serverBootsAnotherBuild`).
   */
  entryChunk?: string
  /**
   * Called once a new build is live, whether this tab's update check installed
   * its worker or another tab activated it. main.tsx passes the soft update's
   * signal (`softUpdate.ts`), which moves this tab onto the new build at its
   * next page change. Without it, another tab's activation reloads this one on
   * the spot.
   */
  onNewBuild?: () => void
}

/** How often a visible tab asks the server whether a new build exists. */
export const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000

/**
 * The floor between two update checks. `visibilitychange` fires on every tab
 * switch, and each check is a request for `sw.js` that the Worker answers — on
 * a plan that counts requests. A minute is far shorter than any deploy cycle.
 */
const MIN_CHECK_GAP_MS = 60 * 1000

/**
 * The document fetched to learn what the server boots now.
 *
 * `/`, because it is the shell a reload or a new tab would get. The query
 * string keeps it off every service-worker route — the precache route's
 * `/` → `index.html` mapping included, in a worker built before
 * `directoryIndex: null` — so the answer is the network's, not the cache's.
 * The Worker serves `/` for it like any other request; assets ignore the query.
 * Under the app's base (`/build/` on salvageunion.io), not the
 * origin's root, which is another app's page there.
 */
const SHELL_PROBE = `${appPath('/')}?sw-shell-probe`

/** The entry chunk `registerServiceWorker` was told this page booted from. */
let bootedEntryChunk: string | undefined

/**
 * Guards against a double reload: `controllerchange` can fire more than once
 * (notably if two tabs activate the same worker at nearly the same moment),
 * and a second reload mid-navigation is user-visible jank.
 */
let reloading = false

/**
 * Activates a waiting worker and reloads once it has taken control.
 *
 * Exported for tests — it takes only the slice of the SW API it uses, so a
 * plain object stands in for a real registration.
 *
 * The reload is driven by `controllerchange` rather than fired straight after
 * `postMessage` because `skipWaiting()` is asynchronous: reloading immediately
 * races the activation and can land back on the OLD worker.
 */
export function activateWaitingWorker(
  registration: Pick<ServiceWorkerRegistration, 'waiting'>,
  container: Pick<ServiceWorkerContainer, 'addEventListener'>,
  reload: () => void
): void {
  const waiting = registration.waiting
  if (!waiting) {
    // Nothing waiting (the new worker has not installed yet, or it activated
    // on its own because the last controlled tab closed). Navigations are
    // network-first, so a plain reload still boots the new build.
    reload()
    return
  }

  container.addEventListener(
    'controllerchange',
    () => {
      if (reloading) return
      reloading = true
      reload()
    },
    { once: true }
  )

  // The kit's message, and Workbox's for a worker a Workbox-era build left waiting.
  waiting.postMessage({ type: 'skip-waiting' })
  waiting.postMessage({ type: 'SKIP_WAITING' })
}

/**
 * Moves this tab onto the build the server now serves: activates the waiting
 * worker if there is one, then reloads. With no service worker at all (dev, an
 * unsupported browser) it is a plain reload.
 */
export async function reloadOntoNewBuild(
  container: ServiceWorkerContainer | undefined = typeof navigator === 'undefined'
    ? undefined
    : navigator.serviceWorker,
  reload: () => void = () => window.location.reload()
): Promise<void> {
  const registration = await container?.getRegistration().catch(() => undefined)
  if (!container || !registration) {
    reload()
    return
  }
  activateWaitingWorker(registration, container, reload)
}

/**
 * Does the server now boot a different build from the one this page runs?
 *
 * Read off the server's current shell: this page is current while that shell
 * references the same content-hashed entry chunk. Any failure — offline, a
 * non-2xx, a blocked fetch, no recorded entry chunk — answers `false`, because
 * the caller reloads on `true`, and a reload the server cannot answer boots
 * the precached old build straight back into the same state: a loop.
 */
export async function serverBootsAnotherBuild(
  entryChunk: string | undefined = bootedEntryChunk,
  fetchShell: () => Promise<Response> = () => fetch(SHELL_PROBE, { cache: 'no-store' })
): Promise<boolean> {
  if (entryChunk === undefined) return false
  try {
    const response = await fetchShell()
    if (!response.ok) return false
    return !(await response.text()).includes(entryChunk)
  } catch {
    // Unreachable server: which build it serves is unknown, so do not reload.
    // The caller asks again on its next backoff step.
    return false
  }
}

/**
 * Asks the browser to look for a new worker: once now, whenever the document
 * becomes visible, and every `UPDATE_CHECK_INTERVAL_MS` while it is visible.
 *
 * The browser checks by itself on every navigation, which a SPA almost never
 * makes — so without this, a long-lived tab or an installed PWA only ever
 * installed a deploy's worker on its next cold start, and the build floor's
 * reload would find nothing waiting to activate.
 *
 * Exported for tests; takes only the slices of the registration and document
 * it uses. Returns a teardown.
 */
export function keepCheckingForUpdates(
  registration: Pick<ServiceWorkerRegistration, 'update'>,
  doc: Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'>,
  {
    now = Date.now,
    every = (tick: () => void, ms: number) => {
      const id = setInterval(tick, ms)
      return () => clearInterval(id)
    },
  }: {
    now?: () => number
    every?: (tick: () => void, ms: number) => () => void
  } = {}
): () => void {
  let lastCheckAt = Number.NEGATIVE_INFINITY

  const check = () => {
    const at = now()
    if (at - lastCheckAt < MIN_CHECK_GAP_MS) return
    lastCheckAt = at
    registration.update().catch(() => {
      // Expected, so not reported: `update()` rejects whenever the network
      // does (offline, a captive portal, a Worker blip), and the next check —
      // the next time the tab is shown, or the next hour — simply tries again.
    })
  }

  const checkIfVisible = () => {
    if (doc.visibilityState === 'visible') check()
  }

  check()
  doc.addEventListener('visibilitychange', checkIfVisible)
  const stopTimer = every(checkIfVisible, UPDATE_CHECK_INTERVAL_MS)

  return () => {
    stopTimer()
    doc.removeEventListener('visibilitychange', checkIfVisible)
  }
}

/** The slices of the browser `registerServiceWorker` uses; tests pass stand-ins. */
export type WorkerContainer = Pick<
  ServiceWorkerContainer,
  'register' | 'controller' | 'addEventListener'
>

/**
 * Registers the service worker, tells `onNewBuild` when a new build is live and
 * keeps a long-lived tab asking for a new one (`keepCheckingForUpdates`).
 *
 * Registered once the page has loaded, so the worker's install never competes
 * with it. A new build is live when a new worker is waiting (already at
 * registration, or once one installs) or when another tab's activation hands
 * this page to a new worker. A first install, with no worker controlling the
 * page yet, is no new build. Without `onNewBuild`, another tab's activation
 * reloads this one and a waiting worker is left for this tab's own move.
 *
 * A failed registration is not fatal — the app runs fine uncached — but it is
 * reported under one fingerprint rather than left as an anonymous rejection.
 */
export function registerServiceWorker(
  options: RegisterOptions = {},
  container: WorkerContainer | undefined = typeof navigator === 'undefined'
    ? undefined
    : navigator.serviceWorker,
  doc: Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'> = document,
  reload: () => void = () => window.location.reload(),
  whenLoaded: (run: () => void) => void = afterLoad
): void {
  bootedEntryChunk = options.entryChunk
  if (!container) return
  const { onNewBuild } = options
  // A worker here before (controlling this page at load, or active at registration, as after a
  // hard reload): then a waiting worker or a change of controller is a new build.
  let before = container.controller !== null
  container.addEventListener('controllerchange', () => {
    // This tab's own move (`activateWaitingWorker`) reloads through its own listener.
    if (before && !reloading) (onNewBuild ?? reload)()
    before = true
  })
  whenLoaded(() => {
    container
      .register(SITE_WORKER.url, { scope: SITE_WORKER.scope })
      .then((registration: ServiceWorkerRegistration | undefined) => {
        // Undefined where a harness stubs `register()` (Playwright's `serviceWorkers: 'block'`).
        if (registration === undefined) return
        if (registration.active) before = true
        // A worker waiting is news only to a caller listening for it: it waits for this tab.
        const waitingNow = () => {
          if (onNewBuild && registration.waiting && before) onNewBuild()
        }
        const watch = (installing: ServiceWorker | null) => {
          installing?.addEventListener('statechange', () => {
            if (installing.state === 'installed') waitingNow()
          })
        }
        waitingNow()
        // The browser's own update check (on navigation) may already be installing one.
        watch(registration.installing)
        registration.addEventListener('updatefound', () => watch(registration.installing))
        keepCheckingForUpdates(registration, doc)
      })
      .catch((error: unknown) => {
        captureException(
          error,
          { stage: 'serviceWorker.register' },
          { fingerprint: ['sw-register-failed'] }
        )
      })
  })
}

/** Runs `run` once the page has loaded, so the worker's install never competes with it. */
function afterLoad(run: () => void): void {
  if (document.readyState === 'complete') run()
  else window.addEventListener('load', run, { once: true })
}
