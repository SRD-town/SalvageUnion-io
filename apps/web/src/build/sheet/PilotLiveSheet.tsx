/**
 * PilotLiveSheet — the pilot branch of the live sheet (`Sheet` dispatches to
 * it), in the poster layout.
 *
 * The body owns the identity band (Workshop-Manual layout): `PilotSheet`
 * renders the `SheetHero` band as its first region. This
 * component's remaining job is the condensed strip and the Related units
 * (`assignedUnitsFor`), handed to `PilotSheet` as `linkedUnits`.
 */

import { resolveEffectiveCrawlerLevel } from 'game-domain/crawlerLevel'
import { pilotCallsign } from 'game-domain/pilotLabel'
import type { Pilot } from 'game-domain/schemas/pilot'
import { isPilotDead, pilotMaxAP, pilotMaxHP, resolvePool } from 'salvageunion-reference/rules'
import { Stat, Text } from '../../components/index'
import { buildSheetCopy } from '../../messages/build-sheet'
import { assignedRail } from './assignedRail'
import { pilotStamp } from './bandStamps.model'
import { CrewParty } from './CrewParty'
import type { LiveSheetStripItem } from './LiveSheet'
import { LiveSheet } from './LiveSheet'
import { PilotSheet } from './PilotSheet'
import type { SheetViewCommonProps } from './sheetViewProps.model'

type PilotLiveSheetProps = SheetViewCommonProps & { pilot: Pilot }

export function PilotLiveSheet({
  pilot,
  composition,
  actions,
  segments,
  band,
  editable,
  readOnly,
  crawlerReadOnly,
  ownerOf,
  store,
  storeState,
  holds,
  hrefFor,
  withheld,
  patch,
  liveInRead = false,
}: PilotLiveSheetProps) {
  // Stat Training follows the pilot's crawler tier (linked crawler, else the
  // manual `crawlerLevel`) — the same level the body sheet derives from.
  const statInput = {
    ...pilot,
    crawlerTechLevel: resolveEffectiveCrawlerLevel(pilot, composition.crawler),
  }
  const maxHP = Math.max(0, pilotMaxHP(statInput))
  const maxAP = Math.max(0, pilotMaxAP(statInput))
  const hp = resolvePool(pilot.currentHP, maxHP)
  const ap = resolvePool(pilot.currentAP, maxAP)

  const strip: LiveSheetStripItem[] = [
    { key: 'hp', label: buildSheetCopy('hp'), value: hp, max: maxHP },
    { key: 'ap', label: buildSheetCopy('ap'), value: ap, max: maxAP },
  ]

  // Related units: the mech it flies and the crawler it crews; an empty
  // crawler place stands in the hand-set crawler level until one is assigned.
  const rail = assignedRail(
    { kind: 'pilot', entity: pilot },
    { composition, withheld, storeState, holds, hrefFor, ownerOf, editable, liveInRead },
    {
      crawler: (
        // With no crawler assigned, its Tech Level is set by hand, and says why.
        <span>
          <Stat
            label={buildSheetCopy('crawlerTechLevel')}
            value={pilot.crawlerLevel ?? 1}
            max={6}
            mode="edit"
            onChange={(v) => patch({ crawlerLevel: Math.max(1, v) })}
          />
          <Text variant="hint">{buildSheetCopy('noCrawlerItsTechLevel')}</Text>
        </span>
      ),
    }
  )

  // In a Game, the Party: everyone else at the table, their pilot and Mechs, after
  // Related units. The only thing the sheet adds in a Game; the layout is the same.
  // Only where the Game's members are known (`ownerOf`, the sheet's own page): Play's
  // panes have their Crew beside them, and a public copy names no table.
  const party =
    typeof pilot.gameId === 'string' && ownerOf !== undefined ? (
      <CrewParty gameId={pilot.gameId} pilotId={pilot.id} hrefFor={hrefFor} ownerOf={ownerOf} />
    ) : null
  const side = party ? (
    <>
      {rail}
      {party}
    </>
  ) : (
    rail
  )

  // The band's title is the callsign; a real name that differs follows it as
  // plain words.
  const callsign = pilotCallsign(pilot)
  const givenName = pilot.name.trim()
  const realName =
    givenName !== '' && givenName.toLowerCase() !== callsign.toLowerCase() ? givenName : undefined

  return (
    <LiveSheet
      variant="pilot"
      pages
      name={callsign}
      nameAside={realName}
      strip={strip}
      segments={segments}
      band={band}
      source={pilot.seedRef ? 'starter' : undefined}
      kindDetail={pilotStamp(pilot.classRef)}
      out={
        isPilotDead(statInput)
          ? {
              stamp: buildSheetCopy('killedInAction'),
              note: buildSheetCopy('injuriesHaveReducedThisPilots'),
            }
          : undefined
      }
      actions={actions}
      renderBody={() => (
        <PilotSheet
          pilot={pilot}
          store={store}
          readOnly={readOnly}
          // Read keeps HP, AP and TP live for whoever may write the sheet (R11).
          live={liveInRead}
          crawlerReadOnly={crawlerReadOnly}
          linkedUnits={side}
        />
      )}
    />
  )
}
