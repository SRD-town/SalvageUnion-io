/**
 * The reference pages' link-preview cards, drawn at build (Jrvs, 2026-12-16:
 * built ahead, not on request). Every entity and pattern page names its card
 * (`ogImagePath`: `/chassis/mule.og.png`, `/chassis/mule/pattern/hauler.og.png`);
 * the kit's `pageShots` (`kithtown/astro/og`) photographs each one on
 * `/og-card/`, the page that draws `OgCard` from the site's own parts, so the
 * picture cannot drift from the page. The build serves its own output while
 * it draws; the dev server answers the same paths on request.
 *
 * `/og-card/` holds the whole game-data corpus, so each lane loads it once and
 * swaps the card in place (`window.__ogSetEntity`), waiting on the marker
 * `OgCardIsland` sets once that card, never another, is drawn.
 *
 * Shared sheets and players' things stay on request (`src/worker/linkPreview.ts`):
 * they are players' data, which no build has.
 */
import { chromeExecutable } from 'gates/lib/chromium'
import type { Previews } from 'kithtown/astro'
import type { PageShotOptions } from 'kithtown/astro/og'
import { pageShots } from 'kithtown/astro/og'
import { itemHref, patternHref } from '../../src/lib/entityHref'
import { getItemStaticPaths, getPatternStaticPaths } from '../../src/lib/staticPaths'

/** One card: the page it belongs to. */
export type OgCardTarget = {
  readonly schema: string
  readonly item: string
  readonly pattern?: string
}

/** The card's served path: the page's own, `.og.png` for its trailing slash (`ogImagePath`). */
function cardPath(card: OgCardTarget): string {
  const page = card.pattern
    ? patternHref(card.schema, card.item, card.pattern)
    : itemHref(card.schema, card.item)
  return `${page.slice(0, -1)}.og.png`
}

/** `OgCardIsland`'s key for a card: a pattern under its chassis. */
const keyOf = (card: OgCardTarget): string =>
  card.pattern
    ? `${card.schema}/${card.item}/pattern/${card.pattern}`
    : `${card.schema}/${card.item}`

/** Every reference card, one per entity and pattern page. */
export function* ogCards(): Generator<[string, OgCardTarget]> {
  for (const { params } of getItemStaticPaths()) {
    const card = { schema: params.schemaId, item: params.itemId }
    yield [cardPath(card), card]
  }
  for (const { params } of getPatternStaticPaths()) {
    const card = { schema: params.schemaId, item: params.itemId, pattern: params.patternId }
    yield [cardPath(card), card]
  }
}

/** How `/og-card/` draws a card, for `pageShots`. */
export const OG_CARD_SHOTS: Omit<PageShotOptions<OgCardTarget>, 'list' | 'browser'> = {
  path: (card) => {
    const query = new URLSearchParams({ schema: card.schema, item: card.item })
    if (card.pattern) query.set('pattern', card.pattern)
    return `/og-card/?${query}`
  },
  ready: (card) => `html[data-og-current="${keyOf(card)}"]`,
  redraw: (card) =>
    `window.__ogSetEntity(${JSON.stringify(card.schema)}, ${JSON.stringify(card.item)}, ${JSON.stringify(card.pattern ?? '')})`,
}

// Imported while the config loads: Vite's module runner, which loads it, is
// closed by the time the build draws. A missing Playwright fails only a draw.
const playwright = import('@playwright/test')
playwright.catch(() => undefined)

export const ogCardPreviews: Previews<OgCardTarget> = pageShots({
  ...OG_CARD_SHOTS,
  list: ogCards,
  browser: async () => {
    const { chromium } = await playwright
    // As gates' launchBrowser chooses it: Playwright's own, else this checkout's or the image's.
    return chromium.launch({ executablePath: chromeExecutable(chromium.executablePath()) })
  },
})
