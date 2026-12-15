/**
 * usePlaySituation — the pilot's play as the whole Cockpit reads it
 * (play.md §3): the seat (`useSeatAt`), the Downtime (`usePlayDowntime`),
 * the Situation they make, the mechs Board offers and the writes that change
 * the Situation. `PlayCockpit` calls it once and hands the `Play` object to
 * the Situation switch and to every column, so all of them agree.
 *
 * On foot and Boarded write the seat's mount; Downtime, while it runs, wins
 * over the mount (`situationOf`). Only solo play or the Game's Mediator may
 * start and end Downtime (`canChangeDowntime`); the server refuses anyone
 * else whatever this says.
 */

import { useGameListing } from '../replica/gameListing'
import { useViewerId } from '../replica/roomCalls'
import { isSignedIn } from '../replica/sync'
import { useSync } from '../replica/syncContext'
import { useUnits } from '../replica/units'
import { useTableRead } from '../replica/useTable'
import { boardMenu } from './boardMenu.model'
import type { PlayTarget } from './play.model'
import { pilotHolder, playReadOnly, standInStamp, standsIn } from './play.model'
import type { Play } from './situation.model'
import { situationOf, soloMechOptions } from './situation.model'
import { useGameBoardSources } from './useBoardSources'
import { useGamePresence } from './useGamePresence'
import { usePlayDowntime } from './usePlayDowntime'
import { useScene } from './useScene'
import { useSeatAt } from './useSeat'

export function usePlaySituation(target: PlayTarget): Play {
  const connection = useSync()
  const store = useUnits()
  // A pilot assigned to somebody else, or to nobody, is read here, not played
  // (LG-02): every control is withdrawn rather than left to the room's refusal.
  const inGame = isSignedIn(connection.status) ? target.gameId : null
  const holder = pilotHolder({
    pilotId: target.pilotId,
    viewerId: useViewerId(),
    pilots: useGameListing(inGame)?.pilots,
    members: useTableRead('games.members', inGame === null ? 'skip' : { gameId: inGame }),
  })
  // A Mediator plays an away player's pilot for them (ADR-069), said on the bar.
  const here = useGamePresence(inGame, 'watch')
  const standingIn = standsIn({ mediator: target.mediator, holder, here })
  const canWrite = connection.canWrite && (holder === null || standingIn)
  const pilot = store.get('pilot', target.pilotId)
  const seat = useSeatAt({ gameId: target.gameId, pilotId: target.pilotId })
  const downtime = usePlayDowntime(target)
  const scene = useScene(target.gameId)
  const sources = useGameBoardSources(target.gameId)

  const mount = seat.seat.mount
  const boardedMechId = mount.kind === 'boarded' ? mount.mechId : null

  const assignedId =
    store.softLinks.find((l) => l.type === 'mech-to-pilot' && l.to.id === target.pilotId)?.from
      .id ?? null
  const assigned = assignedId === null ? null : store.get('mech', assignedId)
  // Standing in, the menu is the player's: their Mechs are theirs, and no spare is assigned for them.
  const mechs =
    target.gameId === null
      ? soloMechOptions(target.pilotId, store.list('mech'), store.softLinks)
      : standingIn
        ? boardMenu({
            pilotId: target.pilotId,
            assigned,
            sources: { ...sources, viewerId: holder?.userId ?? null },
          }).filter((option) => option.state !== 'spare')
        : boardMenu({ pilotId: target.pilotId, assigned, sources })

  const canChangeDowntime = target.gameId === null || target.mediator

  return {
    target,
    pilot,
    situation: situationOf(downtime.downtime.running, mount),
    boardedMech: boardedMechId === null ? null : store.get('mech', boardedMechId),
    boardedMechId,
    mechs,
    setOnFoot: () => {
      if (mount.kind === 'boarded') seat.dismount()
    },
    board: (mechId) => {
      if (mechId !== boardedMechId) seat.board(mechId)
    },
    assignAndBoard: (option) => {
      if (option.serverId !== null && !standingIn) {
        seat.assignAndBoard({ mechId: option.mechId, serverId: option.serverId })
      }
    },
    canChangeDowntime,
    startDowntime: () => {
      if (canChangeDowntime && !downtime.downtime.running) downtime.begin()
    },
    endDowntime: () => {
      if (canChangeDowntime && downtime.downtime.running) downtime.end()
    },
    seat,
    downtime,
    scene,
    canWrite,
    readOnly:
      standingIn && connection.canWrite && holder !== null
        ? standInStamp(holder)
        : playReadOnly(connection, holder),
  }
}
