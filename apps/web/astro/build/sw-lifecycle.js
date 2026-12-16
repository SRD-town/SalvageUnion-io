/**
 * What the site's worker does beyond the kit's (`kithtown/astro/sw`):
 * appended to `/sw.js` by `./serviceWorker.ts` (`src/pwa.ts` says why). The kit
 * decides when a new build takes over (it waits while an app tab is open);
 * this keeps what only this site's history needs:
 *
 * - **The worker being replaced predates the lifecycle marker** (no MARKER, a
 *   Cache Storage entry every worker since writes when it activates): take
 *   over at once AND reload every window. A legacy worker answers navigations
 *   from its precache and never checks for updates while open, so an
 *   installed app that is never closed would sit on it forever. The reload is
 *   a navigation, which this worker sends to the network. A first install
 *   (nothing active) never reloads: there is no old page to rescue.
 * - **A tab still on a Workbox-era build** asks a waiting worker to take over
 *   with Workbox's `SKIP_WAITING` at its next page change, and waits for the
 *   switch to reload: taken as the kit's `skip-waiting` would be from it.
 * - **The Workbox-era caches** go on activate: the saved pages (`pages`) and
 *   the search index's copy (`data`) move into the kit's caches, so what opened
 *   offline before still does; the old precache is deleted.
 *
 * Plain JS: it runs in the worker's global scope, after the kit's worker.
 * `src/__tests__/swLifecycle.test.ts` runs it against fakes.
 */
;((sw) => {
  const MARKER = 'su-sw-v1'
  // Each Workbox-era cache and the kit's cache its copies move to (`PAGES_CACHE` in
  // src/pwa.ts and the kit's data cache, spelled out: this file is plain text in the worker).
  const MOVES = { pages: 'su-pages-v1', data: 'su-data-v1' }
  let legacy = false

  sw.addEventListener('install', (event) => {
    event.waitUntil(
      sw.caches.has(MARKER).then((seen) => {
        legacy = Boolean(sw.registration.active) && !seen
        if (legacy) return sw.skipWaiting()
      })
    )
  })

  sw.addEventListener('message', (event) => {
    if (event.data && event.data.type === 'SKIP_WAITING') event.waitUntil(sw.skipWaiting())
  })

  /** Saved pages and data into the kit's caches (a copy saved since wins), then the Workbox caches go. */
  const retireWorkbox = async () => {
    const names = await sw.caches.keys()
    for (const [old, kit] of Object.entries(MOVES)) {
      if (!names.includes(old)) continue
      const from = await sw.caches.open(old)
      const to = await sw.caches.open(kit)
      for (const request of await from.keys()) {
        if (await to.match(request)) continue
        const response = await from.match(request)
        if (response) await to.put(request, response)
      }
    }
    for (const name of names)
      if (name in MOVES || name.startsWith('workbox-')) await sw.caches.delete(name)
  }

  sw.addEventListener('activate', (event) => {
    const ready = sw.caches
      .open(MARKER)
      .then(() => retireWorkbox().catch(() => undefined))
      .then(() => (legacy ? sw.clients.claim() : undefined))
    event.waitUntil(ready)
    if (!legacy) return
    // NOT inside waitUntil: a reload is a navigation, and navigations wait for
    // activation to finish — awaiting them here would hold activation open.
    ready
      .then(() => sw.clients.matchAll({ type: 'window' }))
      .then((windows) => {
        for (const client of windows) client.navigate(client.url).catch(() => undefined)
      })
      .catch(() => undefined)
  })
})(self)
