/**
 * `astro/build/sw-lifecycle.js` (what the site's worker adds to the kit's)
 * run against a fake worker global. It is plain JS evaluated in the worker's
 * scope, so the test evaluates its source with `self` bound to the fake.
 */

import { describe, expect, it, mock } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PAGES_CACHE } from '../pwa'

const SOURCE = readFileSync(join(import.meta.dir, '../../astro/build/sw-lifecycle.js'), 'utf-8')

type Event = { waitUntil(promise: Promise<unknown>): void; data?: unknown }
type Listener = (event: Event) => void

const READER = 'https://salvageunion.io/chassis/mule/'

function fakeWorker({
  active,
  stores = {},
}: {
  active: boolean
  stores?: Record<string, Record<string, string>>
}) {
  const listeners = new Map<string, Listener>()
  const caches = new Map(
    Object.entries(stores).map(([name, entries]) => [name, new Map(Object.entries(entries))])
  )
  const open = (name: string) => {
    const store = caches.get(name) ?? new Map<string, string>()
    caches.set(name, store)
    return {
      keys: () => Promise.resolve([...store.keys()]),
      match: (key: string) => Promise.resolve(store.get(key)),
      put: (key: string, value: string) => {
        store.set(key, value)
        return Promise.resolve()
      },
    }
  }
  const navigate = mock((_url: string) => Promise.resolve())
  const sw = {
    registration: { active: active ? {} : null },
    caches: {
      has: (name: string) => Promise.resolve(caches.has(name)),
      keys: () => Promise.resolve([...caches.keys()]),
      open: (name: string) => Promise.resolve(open(name)),
      delete: (name: string) => Promise.resolve(caches.delete(name)),
    },
    clients: {
      claim: mock(() => Promise.resolve()),
      matchAll: () => Promise.resolve([{ url: READER, navigate }]),
    },
    skipWaiting: mock(() => Promise.resolve()),
    addEventListener: (type: string, listener: Listener) => listeners.set(type, listener),
  }
  new Function('self', SOURCE)(sw)

  const fire = async (type: string, data?: unknown) => {
    const pending: Promise<unknown>[] = []
    listeners.get(type)?.({ waitUntil: (promise) => pending.push(promise), data })
    await Promise.all(pending)
    // Let the reloads, which run after activation, settle.
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
  const lifecycle = async () => {
    await fire('install')
    await fire('activate')
  }
  return { sw, caches, navigate, fire, lifecycle }
}

describe('sw-lifecycle', () => {
  it('replaces a legacy worker at once and reloads its tabs', async () => {
    const { sw, navigate, lifecycle } = fakeWorker({ active: true })
    await lifecycle()
    expect(sw.skipWaiting).toHaveBeenCalledTimes(1)
    expect(sw.clients.claim).toHaveBeenCalledTimes(1)
    expect(navigate).toHaveBeenCalledWith(READER)
  })

  it('leaves the takeover to the kit when the marker is there, and reloads nothing', async () => {
    const { sw, navigate, lifecycle } = fakeWorker({ active: true, stores: { 'su-sw-v1': {} } })
    await lifecycle()
    expect(sw.skipWaiting).not.toHaveBeenCalled()
    expect(sw.clients.claim).not.toHaveBeenCalled()
    expect(navigate).not.toHaveBeenCalled()
  })

  it('reloads nothing on a first install, and marks the origin', async () => {
    const { navigate, caches, lifecycle } = fakeWorker({ active: false })
    await lifecycle()
    expect(navigate).not.toHaveBeenCalled()
    expect(caches.has('su-sw-v1')).toBe(true)
  })

  it("takes a Workbox-era tab's SKIP_WAITING", async () => {
    const { sw, fire } = fakeWorker({ active: true, stores: { 'su-sw-v1': {} } })
    await fire('message', { type: 'SKIP_WAITING' })
    expect(sw.skipWaiting).toHaveBeenCalledTimes(1)
    await fire('message', { type: 'warm' })
    await fire('message', null)
    expect(sw.skipWaiting).toHaveBeenCalledTimes(1)
  })

  it('moves the saved pages and data into the kit’s caches and deletes the Workbox caches', async () => {
    const { caches, lifecycle } = fakeWorker({
      active: true,
      stores: {
        'su-sw-v1': {},
        pages: { [READER]: 'old mule', 'https://salvageunion.io/': 'old home' },
        [PAGES_CACHE]: { 'https://salvageunion.io/': 'new home' },
        data: { 'https://salvageunion.io/search-index.json': '{}' },
        'workbox-precache-v2-https://salvageunion.io/': { x: 'y' },
        'su-precache-abc': { z: 'z' },
      },
    })
    await lifecycle()
    expect([...caches.keys()].sort()).toEqual([
      'su-data-v1',
      PAGES_CACHE,
      'su-precache-abc',
      'su-sw-v1',
    ])
    expect(Object.fromEntries(caches.get('su-data-v1') ?? [])).toEqual({
      'https://salvageunion.io/search-index.json': '{}',
    })
    expect(Object.fromEntries(caches.get(PAGES_CACHE) ?? [])).toEqual({
      'https://salvageunion.io/': 'new home',
      [READER]: 'old mule',
    })
  })
})
