/**
 * A Game page's tabs: the one tab row every campaign page shares across the
 * Kith Framework family (Overview, the party, the game's own Table), drawn in SU's
 * own look on the band, right of the name. Each tab is its own address
 * (`?tab=crew`), so a tab can be linked and the browser's Back walks them.
 * The page with no `tab` is Overview, so every old link to a Game still lands
 * where it did; the Overview tab itself names `?tab=overview`, because the
 * router counts a link with no search as open on every tab of the page.
 */

import { gamePath } from 'game-domain/entityKinds'

export const GAME_TABS = ['overview', 'crew', 'table'] as const

export type GameTab = (typeof GAME_TABS)[number]

/** The tab a `?tab=` value names; anything else (none, an old or a mistyped one) is Overview. */
export function parseGameTab(value: unknown): GameTab {
  return GAME_TABS.find((tab) => tab === value) ?? 'overview'
}

/** A tab's address: the Game's page with its `?tab=`. */
export function gameTabPath(gameId: string, tab: GameTab): string {
  return `${gamePath(gameId)}?tab=${tab}`
}
