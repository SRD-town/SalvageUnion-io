/**
 * CrewParty — a pilot's Party on its sheet in a Game (`crewParty`): one Mini
 * per crewmate, their pilot by name opening its sheet, each Mech they bring a
 * MECH relation chip opening its own (C11, as `crewPair` draws a pair), and
 * who plays them its head's chip. Read-only in Read and Edit alike: a
 * crewmate's units are theirs.
 *
 * Game only, so the pilot's sheet outside a Game is the same sheet without
 * it; it reads the Game's listing itself, and draws nothing until it comes.
 */

import { useMemo } from 'react'
import { Entity, MiniGrid, relation, SlabSection, Stat } from '../../components/index'
import { unitRowModel } from '../../lib/units/unitModel'
import { buildSheetCopy } from '../../messages/build-sheet'
import { useGameListing } from '../../replica/gameListing'
import { crewParty } from './crewParty.model'
import type { OwnerOf } from './unitOwners.model'

export function CrewParty({
  gameId,
  pilotId,
  hrefFor,
  ownerOf,
}: {
  gameId: string
  pilotId: string
  hrefFor: (kind: 'pilot' | 'mech', id: string) => string | undefined
  ownerOf?: OwnerOf | undefined
}) {
  const listing = useGameListing(gameId)
  const party = useMemo(
    () =>
      listing
        ? crewParty({
            pilotId,
            listing,
            hrefFor,
            playerOf: (id) => ownerOf?.('pilot', id)?.label,
          })
        : null,
    [listing, pilotId, hrefFor, ownerOf]
  )
  if (party === null) return null
  return (
    <SlabSection
      id="crew-party"
      title={buildSheetCopy('party')}
      {...(party.length > 0 ? { count: party.length } : {})}
    >
      {party.length === 0 ? (
        <p className="su-dash-quiet">{buildSheetCopy('nobodyElseInThisGame')}</p>
      ) : (
        <MiniGrid label={buildSheetCopy('party')} edit={false}>
          {party.map((member) => (
            <li key={member.pilot.id} data-party-member="">
              <Entity
                size="mini"
                context="roster"
                model={unitRowModel({ kind: 'pilot', name: member.pilot.name })}
                {...(member.pilot.href
                  ? { mode: { kind: 'link' as const, href: member.pilot.href } }
                  : {})}
                {...(member.player ? { state: <Stat label={member.player} size="mini" /> } : {})}
                relations={member.mechs.map((mech) =>
                  relation(`party-mech-${mech.id}`, buildSheetCopy('mech'), mech.name, {
                    href: mech.href,
                  })
                )}
              />
            </li>
          ))}
        </MiniGrid>
      )}
    </SlabSection>
  )
}
