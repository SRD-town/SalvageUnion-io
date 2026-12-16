import { createMemoryHistory, createRouter, RouterProvider } from '@tanstack/react-router'
import { StrictMode, startTransition } from 'react'
import { createRoot } from 'react-dom/client'
import { ActivityBoot } from './activity/ActivityBoot'
import { launchOf } from './activity/activitySession'
import { ACTIVITY_HOME } from './activity/activityStore'
import { mapActivityUrls } from './activity/frame'
import { firstPaintSchemas, SIGNED_OUT_VIEW_ATTRIBUTE } from './build/account/signedOutView.model'
import { RouteErrorComponent } from './components/shared/RouteErrors'
import { RouteNotFound, RoutePending } from './components/shared/RouteFallbacks'
import { APP_BASE, APP_REWRITE } from './lib/appBase'
import { announceArrivals } from './lib/arrivalFocus'
import {
  initBrowserObservability,
  installChunkRecovery,
  reactRootErrorHandlers,
} from './lib/observability'
import { preloadScriptFont, SCRIPT_FONT_VARIABLE } from './lib/scriptFont'
import { registerServiceWorker } from './lib/sw/register'
import { installSoftUpdate, newBuild } from './lib/sw/softUpdate'
import { installTrustedTypesPolicy } from './lib/trustedTypes'
import { preloadGameData } from './lib/useGameData'
import { setSyncStatus } from './replica/sync'
import { routeTree } from './routeTree.gen'
import { watchInstall } from './runtime/installPrompt'
import { trackScrollbarWidth } from './runtime/scrollbarWidth'
import { saySignInNotice } from './runtime/signInNotice'

// Discord's launch of the Activity (`worker/activityLaunch.ts`): the app runs
// as the Activity (`activity/`), on a router that keeps its place in memory,
// so the frame's address, and the SDK's connection on it, never change.
const activityLaunch = launchOf(window.location.search)

const router = createRouter({
  routeTree,
  ...(activityLaunch === null
    ? {}
    : { history: createMemoryHistory({ initialEntries: [ACTIVITY_HOME] }) }),
  // The app at salvageunion.io/build, and Play at /play (ADR-048, ADR-062,
  // lib/appBase.ts). Routes and links stay root-relative; the rewrite puts each
  // on its path.
  rewrite: APP_REWRITE,
  defaultNotFoundComponent: RouteNotFound,
  defaultPendingComponent: RoutePending,
  // Every route gets its own error boundary, so a crash in one route replaces
  // that route's content and leaves the header to navigate away with. The root
  // route keeps its own full-page one as the last resort. See RouteErrors.tsx.
  defaultErrorComponent: RouteErrorComponent,
  // Every route is a lazy chunk (`autoCodeSplitting`, routeTree.config.ts), so a
  // hover or touchstart starts the chunk and the loader before the tap lands.
  // Loaders must therefore be safe to run early: the entity ones are idempotent
  // hydrates.
  defaultPreload: 'intent',
  // Backing out of a sheet returns the Roster to where the player left it.
  scrollRestoration: true,
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}

// Browser error reporting to the Worker, production builds only.
trackScrollbarWidth()
initBrowserObservability()

// In the Discord Activity's frame, the art host goes through its `/art`
// URL Mapping, the only way Discord's proxy lets it in (`activity/frame.ts`).
void mapActivityUrls(window.location.hostname)

// Installed BEFORE render, because the failure it recovers from — a lazy chunk
// whose build no longer exists on the server — can be thrown by the very first
// route the router resolves. See `installChunkRecovery` in lib/browserObservability.ts.
installChunkRecovery()

// Until `SyncProvider` reports, nobody knows yet whether there is a session,
// so the account's rows are on their way: a route opened at boot waits for
// them (`replica.untilArrived`) rather than rendering an empty roster that
// fills a moment later.
setSyncStatus('syncing')

// The front door's quote face, asked for now so it is in hand before the quote
// paints rather than swapped in under it (lib/scriptFont.ts).
preloadScriptFont(
  window.location.pathname,
  APP_BASE,
  document.fonts,
  getComputedStyle(document.documentElement).getPropertyValue(SCRIPT_FONT_VARIABLE).trim()
)

const rootEl = document.getElementById('root')
if (!rootEl) throw new Error('Root element not found')

// The error hooks are how a render crash gets reported: an error a boundary
// catches never reaches the window's `error` event, which is all the reporter hears.
//
// The first render is a transition: React renders it in slices that yield to
// the browser every few milliseconds, so a tap during boot (the Union bar, a
// signed-out view the shell already shows) answers at once rather than waiting
// out one long task (half a second on a throttled phone at /build/).
const renderApp = (root: HTMLElement) => {
  const reactRoot = createRoot(root, reactRootErrorHandlers)
  const app = <RouterProvider router={router} />
  startTransition(() => {
    reactRoot.render(
      <StrictMode>{activityLaunch === null ? app : <ActivityBoot app={app} />}</StrictMode>
    )
  })
}

// Opening on a signed-out view the shell already shows (`SIGNED_OUT_VIEW_ATTRIBUTE`),
// the first render, which replaces it, waits until the live one can draw in
// its place: its schemas and its route. Sooner, the root's own waits would
// swap the page for a spinner. A failure renders anyway: the gates retry.
let firstRender: Promise<unknown> = Promise.resolve()

// The whole dataset, once the first route has loaded and drawn and the
// browser is idle: the root asked only for what that route's first paint
// waits on (`firstPaintSchemas`), and the rest is for whatever is opened
// next. Fetched sooner, its 700 KB shares a phone's connection with that first
// paint and holds it back by seconds. Deduplicated where the root asked for it
// all (`preloadGameData`).
const whenIdle = (run: () => void): void => {
  if ('requestIdleCallback' in window) window.requestIdleCallback(run, { timeout: 5000 })
  else setTimeout(run, 2000)
}
// Each new page of a client-side navigation is said, and its heading focused.
announceArrivals(router)

const stopWaiting = router.subscribe('onResolved', () => {
  stopWaiting()
  void firstRender.then(() => whenIdle(() => void preloadGameData('all', 'full')))
})

if (activityLaunch === null && document.documentElement.hasAttribute(SIGNED_OUT_VIEW_ATTRIBUTE)) {
  firstRender = Promise.allSettled([
    preloadGameData(firstPaintSchemas(window.location.pathname), 'full'),
    router.load(),
  ]).then(() => renderApp(rootEl))
} else {
  renderApp(rootEl)
}

// The one service-worker registration (lib/sw/register.ts). A new worker
// installs and then waits while an app tab is open, rather than taking over
// this page mid-session (`holdWhile`, src/pwa.ts).
// A breaking deploy's build floor reloads an open tab at once
// (lib/connection/buildFloor.ts); a compatible one waits for its next page
// change (lib/sw/softUpdate.ts).
// register() is handed a plain string: the default policy lets `/sw.js`
// through (lib/trustedTypes.ts).
installTrustedTypesPolicy()
// The Activity's frame may register no service worker (Discord's proxy refuses it).
if (activityLaunch === null)
  registerServiceWorker({
    // This module IS the entry chunk, so its URL carries this build's content
    // hash — which is what the server's current shell is compared against.
    entryChunk: new URL(import.meta.url).pathname,
    onNewBuild: newBuild.markLive,
  })

// A compatible new build is picked up at the next page change, as a full load
// of that page (lib/sw/softUpdate.ts). Nothing reloads under the player.
if (activityLaunch === null) installSoftUpdate(router)

// The foot's "Install app" (runtime/installPrompt.ts): drawn once the browser
// offers an install, never in the Activity's frame, which gets no offer.
if (activityLaunch === null) watchInstall()

// A sign-in that did not finish and came back here: its one notice.
saySignInNotice()
