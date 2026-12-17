/**
 * useKithSide — a Game's Kith.town side (ADR-070), for `GameKith` on its home.
 */

import { useEffect, useState } from 'react'
import type { GameCallResult } from '../../replica/roomCalls'
import { roomCall } from '../../replica/roomCalls'

/** The Game's Kith side: its Kith table, or why there is none. */
export type KithSide = GameCallResult<'kith.table'>

/**
 * The Game's Kith side, read once when the page opens and again after its own
 * Kith answers, never on every room change: each read asks Kith, and a table at
 * play changes its rooms many times a minute. Undefined until read. The page
 * reads it above its tabs, so a player's Kith seat is kept on every tab and
 * coming back to Overview asks Kith nothing.
 */
export function useKithSide(gameId: string) {
  const [side, setSide] = useState<KithSide | undefined>(undefined)
  useEffect(() => {
    let live = true
    roomCall('kith.table', { gameId }).then(
      (read) => {
        if (live) setSide(read)
        // A seated player's pilot goes on their Kith seat, after the table is drawn.
        if (read.table?.member) void roomCall('kith.character', { gameId }).catch(() => undefined)
      },
      // Not in the Game, or the call failed: no section to show.
      () => live && setSide(undefined)
    )
    return () => {
      live = false
    }
  }, [gameId])
  return [side, setSide] as const
}
