/**
 * GameBand — the head of a Game's own page (ADR-052 §5): Play's
 * chapter band (the Manage context's band, ruleset §1.9) whose row keeps the
 * page's measure (`--page-measure`), the Game's name notched into its foot as the page's
 * `h1`, and the ways into the Cockpit beside it on the band's foot, wrapping up
 * over the name when they do not fit (`asideAt="controls"`).
 *
 * Every member gets a way into the Cockpit. The
 * Mediator's is a **Mediate** chip after a **YOU MEDIATE** stamp, opening
 * Play's Mediator screen (`/play/games/$gameId/mediate`, play.md §10); a pilot's is
 * the hub's `actions`, a **Play** chip that asks which pilot to play
 * (`LaunchPlay`), beside Mediate when the Mediator plays one too.
 *
 * The group session (`useGameSession`, play.md §10): Mediate is the Mediator's
 * one door whether or not one is live (ruleset §3.13), Prep beside it and the
 * session's state under the pair, saying what starts one: running an
 * encounter, giving the turn or telling the table on Mediate (r6 C3, r7 C12).
 * While it is live the band also holds **End group session**, and everyone
 * else reads a **SESSION LIVE** stamp before Play.
 * While the table plays under a Scene condition the band names it (**SCENE · RADIATION
 * STORM**), so one left on is never unseen.
 */

import { mediatePath } from 'game-domain/entityKinds'
import type { CSSProperties, ReactNode } from 'react'
import { Cluster } from '../../components/app'
import { Badge, Button, ChapterBand, tokens } from '../../components/index'
import { PAGE_MEASURE } from '../../lib/pageMeasure'
import { playCopy } from '../../messages/play'
import { playGamesCopy } from '../../messages/play-games'
import { mediatorCopy } from '../../messages/play-mediator'
import { PLAY_STARTS_SESSION } from '../../rooms/game/session'
import { SessionControl } from '../SessionControl'
import type { GameSession } from '../useGameSession'
import { GameTitle } from './GameTitle'
import { gamePrepPath } from './prep/gamePrep.model'

/**
 * The stamp shares its line with the Compact Mediate (§4.7): it is drawn that
 * Size's height, its words centred, and lifts with it on touch.
 */
const STAMP_AT_COMPACT = {
  alignItems: 'center',
  boxSizing: 'border-box',
  display: 'inline-flex',
  height: 'var(--size-compact)',
} satisfies CSSProperties

/** Every door in one row, the session's state under it (r6 C3, r7 C12). */
const DOOR = {
  alignItems: 'flex-start',
  display: 'inline-flex',
  flexDirection: 'column',
  gap: tokens.space[4],
} satisfies CSSProperties

/** In the band's corner the doors keep to its right edge, the state under them. */
const DOOR_AT_CORNER = {
  ...DOOR,
  alignItems: 'flex-end',
  textAlign: 'end',
} satisfies CSSProperties

const DOOR_STATE = {
  fontFamily: tokens.font.body,
  fontSize: tokens.fontSize.caption,
  lineHeight: 1.3,
} satisfies CSSProperties

export function GameBand({
  gameId,
  name,
  mediator = false,
  actions,
  session,
  scene = '',
  organizer = false,
  tabs,
}: {
  gameId: string | null
  /** The Game's name; "Game" while it loads. */
  name: string
  /** The viewer mediates this Game (`games.get`'s membership flag). */
  mediator?: boolean
  /** The Play chip button, right of the name (`LaunchPlay`), after Mediate when both show. */
  actions?: ReactNode
  /** The Game's group session (`useGameSession`); null while it loads. */
  session?: GameSession | null
  /** The Scene conditions that are on, by name; empty with none (r4 A11). */
  scene?: string
  /** The viewer organises this Game: its name is renamed in place (r6 C9). */
  organizer?: boolean
  /**
   * The page's tab row (`GameTabs`). With it the tabs take the title's line,
   * right of the name, and the doors move up to the band's top-right corner.
   */
  tabs?: ReactNode
}) {
  const mediates = mediator && gameId !== null
  const live = session?.live === true
  const doors =
    mediates || actions || live ? (
      // One row of doors, so a phone's strip under the band keeps them on a
      // line; the session's state under the whole row (r7 C12).
      <span style={tabs === undefined ? DOOR : DOOR_AT_CORNER}>
        <Cluster gap={8}>
          {mediates && (
            <>
              {/* The table's first act on Mediate starts the session (r6
                      C3), so the band holds no Start of its own. The band's one
                      rust button (ruleset §3.13). */}
              <Button
                href={mediatePath(gameId)}
                variant="primary"
                size="compact"
                aria-describedby={`${gameId}-session-state`}
              >
                {playGamesCopy('mediate')}
              </Button>
              {/* The Game's Prep (ADR-067 §3): any other control on a pink band is ink (R44). */}
              <Button href={gamePrepPath(gameId)} variant="ink" size="compact">
                {playGamesCopy('prep')}
              </Button>
              {/* Ending tells the whole table, so it asks first (`SessionControl`). */}
              {live && <SessionControl session={session ?? null} />}
            </>
          )}
          {/* A condition left on says so outside Play too (r4 A11). */}
          {/* Only while the table plays: left on after it, it is stale (r6 C2). */}
          {scene !== '' && live && (
            <Badge shape="stamp" size="compact" style={STAMP_AT_COMPACT}>
              {mediatorCopy('sceneUnderStamp', { scene })}
            </Badge>
          )}
          {live && !mediates && (
            <Badge shape="stamp" size="compact" style={STAMP_AT_COMPACT}>
              {playCopy('sessionLive')}
            </Badge>
          )}
          {actions}
        </Cluster>
        {mediates && (
          <span id={`${gameId}-session-state`} style={DOOR_STATE}>
            {live
              ? playCopy('sessionLive')
              : PLAY_STARTS_SESSION === 'auto'
                ? playGamesCopy('sessionStartsWithPlay')
                : playGamesCopy('noSessionYet')}
          </span>
        )}
      </span>
    ) : undefined
  return (
    <ChapterBand
      tone="play"
      measure={PAGE_MEASURE}
      id="game-band-heading"
      // The Organiser's Rename stands in the title: the heading is the name alone (LG8-22).
      titleLabel={organizer && gameId !== null ? name : undefined}
      asideAt="controls"
      aside={tabs ?? doors}
      corner={tabs === undefined ? undefined : doors}
    >
      {gameId === null ? name : <GameTitle gameId={gameId} name={name} editable={organizer} />}
    </ChapterBand>
  )
}
