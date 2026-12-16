/**
 * A Game's page — /campaigns/:gameId (ADR-052 §5)
 *
 * The Game's management page in Play: its roster, crew and seats, proposals,
 * the invite link, the Mediator and the Game's settings (`GamePage`). Separate
 * from the Mediator's live Cockpit (`/campaigns/:gameId/mediate`); both Cockpits link
 * here from their ⋯. Who may see it is `games.get`'s question, asked live in
 * the component: a Game you are not in reads as an explanation.
 */

import { createFileRoute } from '@tanstack/react-router'
import { PRODUCT } from 'game-domain/product'
import { ActivityHome } from '../../activity/ActivityHome'
import { useActivity } from '../../activity/activityStore'
import { areaTitle } from '../../lib/pageTitle'
import { routesCopy } from '../../messages/routes'
import { GamePage } from '../../play/games/GamePage'
import type { GameTab } from '../../play/games/gameTabs.model'
import { parseGameTab } from '../../play/games/gameTabs.model'

export const Route = createFileRoute('/campaigns/$gameId')({
  head: () => ({ meta: [{ title: areaTitle(PRODUCT.play, routesCopy('game')) }] }),
  // The page's tab (`?tab=crew`); Overview is the page with none.
  validateSearch: (search: Record<string, unknown>): { tab?: GameTab } => {
    const tab = parseGameTab(search.tab)
    return tab === 'overview' ? {} : { tab }
  },
  component: GamePageRoute,
})

function GamePageRoute() {
  const { gameId } = Route.useParams()
  const { tab } = Route.useSearch()
  const activity = useActivity()
  // In the Discord Activity: the Game's line and its door; managing it is the web's.
  if (activity !== null) return <ActivityHome only={gameId} />
  // Parsed again here: the router keeps a raw value that `validateSearch` dropped.
  return <GamePage gameId={gameId} tab={parseGameTab(tab)} />
}
