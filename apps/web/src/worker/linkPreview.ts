/**
 * Link previews for player things: the unfurl's words in the
 * shell, and its picture on request.
 *
 * ## The words
 *
 * An unfurl bot (`Discordbot/2.0`) asks for `/p/:kind/:appId` or
 * `/campaigns/invite/:token` (the link the app and the bot hand out; an old
 * `/build/invite/:token` or `/join/:code` link 301s there first,
 * `../lib/redirects.ts`) without
 * `Sec-Fetch-Mode: navigate`, so it reaches the Worker
 * rather than Static Assets' SPA fallback. `metaFor` asks the shared database
 * what a stranger may see (`publicPreview`, `invitePreview`), turns
 * the answer into the card's words (`previewSummary.ts`, shared with the
 * render surface) and the shell's meta block is swapped for them.
 *
 * - A sheet or pattern that is not shared by link unfurls as the plain
 *   **Private** card: no name, no stats, no maker. Private and missing are the
 *   same answer, as on the page.
 * - A pattern shared by link also carries its Discord Component Embed
 *   (the preview's `componentEmbed`): Discord draws it as the card a book
 *   pattern's page gets, marked homebrew.
 * - A dead invite, or a database that does not answer, keeps the sitewide
 *   defaults: an unfurl is never worth a broken page.
 *
 * ## The picture
 *
 * `og:image` is `/og/:kind/:id.png?v=<version>`, and `ogImage` answers it by
 * screenshotting the SPA's `/og/:kind/:id` render surface (`OgCard` at 1200 ×
 * 630) through Cloudflare Browser Rendering. The version is a hash of the
 * public answer, so an edit is a new image, and the cache is keyed by it:
 *
 * - **cached by version** in the Cache API, so a card renders once per edit;
 * - **purged on edit**: every request re-reads the answer first, so a stale
 *   version is never served, whatever `v` the URL carries;
 * - **purged when made private**: that re-read answers null, and the request
 *   gets the private card instead. The old version's entry is unreachable;
 * - **rate limited** per location (`OG_RENDER_LIMIT`): past the cap a fresh
 *   render answers 404, and the unfurl goes without its picture.
 *
 * Rendering needs `CF_ACCOUNT_ID` and `BROWSER_RENDERING_TOKEN` (owner-set
 * secrets). Without them no `og:image` is advertised and the unfurl is text.
 *
 * Every URL is built from the request's own origin and the app's base, so
 * it works on salvageunion.io/build and on a Worker Preview alike.
 */

import { APP_BASE, routeInApp } from '../lib/appBase'
import { fnv1a } from '../lib/fnv1a'
import type {
  InvitePreviewAnswer,
  PreviewAnswer,
  PreviewCard,
  PreviewKind,
} from '../lib/linkPreview/previewSummary'
import {
  inviteCard,
  isPreviewKind,
  previewWords,
  privateCard,
  sheetCard,
  titleCaseSlug,
} from '../lib/linkPreview/previewSummary'
import { reportError } from './errorReports'
import type { SharedDb } from './shared/db'
import { invitePreview } from './shared/games'
import { publicPreview } from './shared/publicSheets'
import type { ShellMeta } from './shellMeta'

export type PreviewEnv = {
  /** The shared database (`./shared/db.ts`): what a stranger may see. */
  SHARED?: SharedDb
  /** The Cloudflare account Browser Rendering bills to. */
  CF_ACCOUNT_ID?: string
  /** An API token with Browser Rendering edit permission. */
  BROWSER_RENDERING_TOKEN?: string
  /** Caps fresh renders per Cloudflare location (`ratelimits` in wrangler.jsonc). */
  OG_RENDER_LIMIT?: RenderLimit
}

/** The slice of a Workers Rate Limiting binding this uses. */
type RenderLimit = {
  limit(options: { key: string }): Promise<{ success: boolean }>
}

/** The routes a player shares, and what they name. */
export type PreviewRoute =
  | { type: 'sheet'; kind: PreviewKind; id: string }
  | { type: 'invite'; code: string }

/**
 * Bump when the card's RENDERING changes (OgCard, ChapterBand, fonts), since
 * the answer alone cannot see it: every cached image re-renders.
 */
const OG_RENDER_VERSION = 1

const SEGMENT = /^[A-Za-z0-9_-]{1,64}$/

/** The shared route a path names, or null. */
export function previewRouteOf(path: string): PreviewRoute | null {
  const parts = path.split('/').filter((part) => part.length > 0)
  if (parts.length === 3 && parts[0] === 'p') {
    const [, kind = '', id = ''] = parts
    return isPreviewKind(kind) && SEGMENT.test(id) ? { type: 'sheet', kind, id } : null
  }
  // `/campaigns/invite/:token` is every invite link handed out today (`invitePath`,
  // and the bot's DM); the token is the invite's code.
  if (parts.length === 3 && parts[0] === 'campaigns' && parts[1] === 'invite') {
    const code = parts[2] ?? ''
    return SEGMENT.test(code) ? { type: 'invite', code } : null
  }
  return null
}

export type Fetch = (input: Request | string, init?: RequestInit) => Promise<Response>

/** The public answer behind a route: what the card and its version are made of. */
type Resolved =
  | { kind: 'sheet'; route: PreviewRoute & { type: 'sheet' }; answer: PreviewAnswer | null }
  | { kind: 'invite'; route: PreviewRoute & { type: 'invite' }; answer: InvitePreviewAnswer | null }

/** The public answer behind a route, from the shared database; `undefined` when it failed. */
async function resolve(route: PreviewRoute, env: PreviewEnv): Promise<Resolved | undefined> {
  if (!env.SHARED) return undefined
  try {
    if (route.type === 'sheet') {
      return { kind: 'sheet', route, answer: await publicPreview(env.SHARED, route.kind, route.id) }
    }
    return { kind: 'invite', route, answer: await invitePreview(env.SHARED, route.code) }
  } catch (error) {
    reportError(error, { where: 'linkPreview.resolve', route: route.type })
    return undefined
  }
}

/**
 * The page address the card's foot prints: host and path, never a scheme.
 * `base` is the app's base path (`APP_BASE`).
 */
function addressOf(origin: string, route: PreviewRoute, base: string): string {
  const host = new URL(origin).host
  return route.type === 'sheet' ? `${host}${base}/p/${route.kind}/${route.id}` : host
}

function cardOf(resolved: Resolved, origin: string, base: string): PreviewCard | null {
  if (resolved.kind === 'sheet') {
    const address = addressOf(origin, resolved.route, base)
    return resolved.answer
      ? sheetCard(resolved.answer, titleCaseSlug, address)
      : privateCard(new URL(origin).host)
  }
  // A dead invite is not a private thing: it keeps the sitewide defaults.
  return resolved.answer
    ? inviteCard(resolved.answer, addressOf(origin, resolved.route, base))
    : null
}

/** FNV-1a, as eight hex digits: a cache key, not a secret. */
export function versionOf(value: unknown): string {
  return fnv1a(`${OG_RENDER_VERSION}:${JSON.stringify(value)}`)
    .toString(16)
    .padStart(8, '0')
}

/** An answer as the picture draws it: the Discord card is not part of the image. */
function withoutEmbed<T extends object>(answer: T): T {
  if (!('componentEmbed' in answer)) return answer
  const { componentEmbed: _embed, ...drawn } = answer
  return drawn as T
}

/** Where a resolved route's picture lives, versioned by what it shows. */
function imagePathOf(resolved: Resolved): string {
  if (resolved.answer === null) return `/og/private.png?v=${OG_RENDER_VERSION}`
  const v = versionOf(withoutEmbed(resolved.answer))
  return resolved.kind === 'sheet'
    ? `/og/${resolved.route.kind}/${resolved.route.id}.png?v=${v}`
    : `/og/invite/${resolved.route.code}.png?v=${v}`
}

function canRender(env: PreviewEnv): boolean {
  return !!env.CF_ACCOUNT_ID && !!env.BROWSER_RENDERING_TOKEN
}

/** The meta block for a shared route, or null to keep the sitewide defaults. */
export async function metaFor(
  route: PreviewRoute,
  url: URL,
  env: PreviewEnv,
  base = APP_BASE
): Promise<ShellMeta | null> {
  const resolved = await resolve(route, env)
  if (resolved === undefined) return null
  const card = cardOf(resolved, url.origin, base)
  if (card === null) return null
  const words = previewWords(card)
  // Only a public sheet is a page search should list, at one address.
  const canonical =
    resolved.kind === 'sheet' && resolved.answer
      ? `${url.origin}${base}/p/${resolved.route.kind}/${resolved.route.id}`
      : undefined
  // A shared pattern unfurls in Discord as its card, as a book pattern's page does.
  const componentEmbed = resolved.kind === 'sheet' ? resolved.answer?.componentEmbed : undefined
  return {
    ...words,
    ...(componentEmbed ? { componentEmbed } : {}),
    url: `${url.origin}${url.pathname}`,
    ...(canonical ? { canonical } : {}),
    ...(canRender(env)
      ? { image: { url: `${url.origin}${base}${imagePathOf(resolved)}`, alt: words.title } }
      : {}),
  }
}

/** `/og/:kind/:id.png` and `/og/private.png` — the picture routes. */
export function isOgImagePath(path: string): boolean {
  return path.startsWith('/og/') && path.endsWith('.png')
}

/** The render surface a picture route screenshots, and its route for the answer. */
function surfaceOf(path: string): { surface: string; route: PreviewRoute | null } | null {
  if (path === '/og/private.png') return { surface: '/og/private', route: null }
  const match = path.match(/^\/og\/([a-z]+)\/([A-Za-z0-9_-]{1,64})\.png$/)
  if (!match) return null
  const [, kind = '', id = ''] = match
  if (kind === 'invite') return { surface: `/og/invite/${id}`, route: { type: 'invite', code: id } }
  if (isPreviewKind(kind))
    return { surface: `/og/${kind}/${id}`, route: { type: 'sheet', kind, id } }
  return null
}

/** The slice of the Cache API this uses. */
export type ImageCache = {
  match(key: Request): Promise<Response | undefined>
  put(key: Request, response: Response): Promise<void>
}

const NOT_FOUND = () =>
  new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } })

/**
 * One screenshot of a render surface, through Browser Rendering's REST API.
 * It waits for `[data-og-ready]`, which the surface sets once its card, data
 * and fonts are in. The reference cards are not drawn here: the build draws
 * them (`astro/build/ogCards.ts`).
 */
async function screenshot(
  env: Pick<PreviewEnv, 'CF_ACCOUNT_ID' | 'BROWSER_RENDERING_TOKEN'>,
  url: string,
  fetchImpl: Fetch
): Promise<ArrayBuffer | null> {
  const ready = '[data-og-ready]'
  const res = await fetchImpl(
    `https://api.cloudflare.com/client/v4/accounts/${env.CF_ACCOUNT_ID}/browser-rendering/screenshot`,
    {
      method: 'POST',
      headers: {
        authorization: `Bearer ${env.BROWSER_RENDERING_TOKEN}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        url,
        viewport: { width: 1200, height: 630 },
        gotoOptions: { waitUntil: 'networkidle0', timeout: 30_000 },
        waitForSelector: { selector: ready, timeout: 20_000 },
        screenshotOptions: { type: 'png' },
      }),
    }
  )
  if (!res.ok || !(res.headers.get('content-type') ?? '').startsWith('image/')) {
    reportError(new Error(`browser rendering answered ${res.status}`), {
      where: 'linkPreview.screenshot',
    })
    return null
  }
  return res.arrayBuffer()
}

/**
 * Answer a picture route: the current version's PNG, from the cache or freshly
 * rendered. A thing that is no longer shared gets the private card; a route
 * that names nothing is a 404.
 */
export async function ogImage(
  request: Request,
  env: PreviewEnv,
  deps: { cache: ImageCache | undefined; fetch?: Fetch; base?: string }
): Promise<Response> {
  const fetchImpl = deps.fetch ?? fetch
  const base = deps.base ?? APP_BASE
  const url = new URL(request.url)
  const target = surfaceOf(routeInApp(url.pathname, base) ?? url.pathname)
  if (target === null || !canRender(env)) return NOT_FOUND()

  let surface = target.surface
  let version = String(OG_RENDER_VERSION)
  if (target.route !== null) {
    const resolved = await resolve(target.route, env)
    if (resolved === undefined || (resolved.kind === 'invite' && resolved.answer === null)) {
      return NOT_FOUND()
    }
    if (resolved.answer === null) {
      // Made private since the link was posted: the plain card, never the old one.
      surface = '/og/private'
    } else {
      version = versionOf(withoutEmbed(resolved.answer))
    }
  }

  const key = new Request(`${url.origin}${base}${surface}.png?v=${version}`)
  const cached = await deps.cache?.match(key)
  if (cached) return cached

  // Only a fresh render spends Browser Rendering time, so only it is capped. The
  // cache is per location, so a burst of new links (or a crawler walking them)
  // re-renders in each; past the cap the unfurl simply has no picture.
  const allowed = (await env.OG_RENDER_LIMIT?.limit({ key: 'og-render' }))?.success ?? true
  if (!allowed) return NOT_FOUND()

  const png = await screenshot(env, `${url.origin}${base}${surface}`, fetchImpl)
  if (png === null) return NOT_FOUND()
  const response = new Response(png, {
    headers: {
      'content-type': 'image/png',
      // A day: the URL's `v` changes on every edit, and a private thing's
      // request is answered afresh above whatever a client still holds.
      'cache-control': 'public, max-age=86400',
    },
  })
  await deps.cache?.put(key, response.clone())
  return response
}
