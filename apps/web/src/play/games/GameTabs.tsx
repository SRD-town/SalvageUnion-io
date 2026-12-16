/**
 * GameTabs — a Game page's tab row, on its band right of the name (Jrvs, Dec
 * 16: the tabs sit beside the title, never under it, so the title's cut-out
 * stays the band's one hole). The tabs every campaign page in the Kith.town
 * family shares (`gameTabs.model.ts`), in SU's band look: ink controls, the
 * open one marked `aria-current="page"`. Each is a link to its own address,
 * so Back walks them and a tab can be shared.
 *
 * What a role may do changes inside the tabs, never which tabs there are.
 */

import { Button } from '../../components/index'
import { playGamesCopy } from '../../messages/play-games'
import type { GameTab } from './gameTabs.model'
import { GAME_TABS, gameTabPath } from './gameTabs.model'

/** A tab's words, each key said whole so the copy catalogue sees it. */
function tabLabel(tab: GameTab): string {
  if (tab === 'crew') return playGamesCopy('tabCrew')
  if (tab === 'table') return playGamesCopy('tabTable')
  return playGamesCopy('tabOverview')
}

export function GameTabs({ gameId, tab }: { gameId: string; tab: GameTab }) {
  return (
    <nav aria-label={playGamesCopy('gameTabs')} className="su-rail su-game-tabs">
      {GAME_TABS.map((name) => (
        <Button
          key={name}
          href={gameTabPath(gameId, name)}
          variant="ink"
          size="compact"
          className="su-game-tab"
          aria-current={name === tab ? 'page' : undefined}
        >
          {tabLabel(name)}
        </Button>
      ))}
    </nav>
  )
}
