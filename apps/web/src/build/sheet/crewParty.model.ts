/**
 * A pilot's Party in a Game: everyone else at the table, each as their pilot
 * and the Mech or Mechs they bring. The one thing a pilot's sheet in a Game
 * has that the same sheet outside one does not: the layout is otherwise the
 * same sheet (R11), the Party one more section in its side column.
 *
 * Pure over the Game's listing (`useGameListing`): every owned pilot but the
 * sheet's own, each with the mech assigned to carry it (`mech-to-pilot`)
 * first, then the other mechs its player holds in the Game that carry no
 * other pilot. A player with more than one pilot gets only each pilot's
 * assigned mech, since which pilot the rest belong to is not said. A pilot
 * nobody holds (UNASSIGNED) is not anyone's, so not the party's; a Mech
 * nobody holds shows only where it is assigned to carry a crewmate's pilot.
 */

import type { SoftLink } from 'game-domain/schemas/softLink'
import { unitDisplayName } from '../../lib/entities/unitDisplayName'
import type { ServerOwnable } from '../../lib/games/gameRoster'
import { rowAppId } from './readOnlySheetStore.model'

/** One unit in the Party: its id, the name a player reads, and its sheet. */
type PartyUnit = { id: string; name: string; href?: string | undefined }

/** One crewmate: their pilot, then their Mechs, and who plays them. */
export type PartyMember = {
  pilot: PartyUnit
  mechs: PartyUnit[]
  /** Who plays them, the owner chip's words; absent when the Game's members are not known. */
  player?: string | undefined
}

type Listing = {
  pilots: readonly ServerOwnable[]
  mechs: readonly ServerOwnable[]
  softLinks: readonly Pick<SoftLink, 'type' | 'from' | 'to'>[]
}

const nameOf = (row: ServerOwnable): string => {
  const body = (row.body ?? {}) as { name?: unknown; callsign?: unknown }
  return unitDisplayName({
    name: typeof body.name === 'string' ? body.name : '',
    ...('callsign' in body ? { callsign: body.callsign } : {}),
  })
}

export function crewParty(args: {
  /** The pilot whose sheet this is: left out of its own Party. */
  pilotId: string
  listing: Listing
  hrefFor: (kind: 'pilot' | 'mech', id: string) => string | undefined
  /** Who plays a pilot, by its id (the owner chip's label). */
  playerOf?: ((pilotId: string) => string | undefined) | undefined
}): PartyMember[] {
  const { pilotId, listing, hrefFor, playerOf } = args
  const unit = (kind: 'pilot' | 'mech', row: ServerOwnable, id: string): PartyUnit => ({
    id,
    name: nameOf(row),
    href: hrefFor(kind, id),
  })
  const pilots = listing.pilots.flatMap((row) => {
    const id = rowAppId(row)
    return id !== null && row.ownerId !== null ? [{ row, id, owner: row.ownerId }] : []
  })
  const mechs = listing.mechs.flatMap((row) => {
    const id = rowAppId(row)
    return id !== null ? [{ row, id }] : []
  })
  // Which pilot each mech carries (`mech-to-pilot`, one each way).
  const carries = new Map<string, string>()
  // Only a link to a pilot the Game lists: a stale one must not hide a player's spare Mech.
  const listed = new Set(pilots.map((p) => p.id))
  for (const link of listing.softLinks) {
    if (link.type === 'mech-to-pilot' && listed.has(link.to.id))
      carries.set(link.from.id, link.to.id)
  }
  const pilotsOf = new Map<string, number>()
  for (const p of pilots) pilotsOf.set(p.owner, (pilotsOf.get(p.owner) ?? 0) + 1)

  return pilots
    .filter((p) => p.id !== pilotId)
    .map((p) => {
      const assigned = mechs.filter((m) => carries.get(m.id) === p.id)
      const held =
        pilotsOf.get(p.owner) === 1
          ? mechs.filter((m) => !carries.has(m.id) && m.row.ownerId === p.owner)
          : []
      const player = playerOf?.(p.id)
      return {
        pilot: unit('pilot', p.row, p.id),
        mechs: [...assigned, ...held].map((m) => unit('mech', m.row, m.id)),
        ...(player ? { player } : {}),
      }
    })
}
