/**
 * GameRoster — a Game's crew on its page in Play: one list, read at a glance
 * before you sit down.
 *
 * ## Play lists the crew; Build keeps it
 *
 * Play only plays (ADR-052 §3), so the
 * crew here is not a second Training Bay. There is no create, no pattern and
 * no copy: each row opens its unit's sheet in Build, and the head
 * links out to Build for the rest — **+ New Pilot** (Build's own wizard,
 * started for this Game, `/pilots/new?game=<id>`, ADR-052 §3), the table
 * runner's **+ New Crawler** while the Game has none. Moving a unit in or out
 * is its ⋯ menu's, in the Training Bay, one tab away (ADR-066).
 *
 * ## One list, the crawler first
 *
 * The crawler (★ Primary first), then the pilots, each with its seat (its HP)
 * and the mech assigned to it as a linked Mini, then the mechs, each its own
 * row so an unassigned one can be picked up; an assigned mech a pilot flies
 * rides its pilot's row only. Yours lead each kind; a seal says whose a row is (`OwnerSeal`),
 * an UNASSIGNED seal assigning it to you. The head counts the seats.
 *
 * ## What stays here
 *
 * The verbs about a unit's place at this table, in a row's ⋯ menu: Unassign
 * (its holder's, or the table runner's), Assign to each member (the table
 * runner's), Take off the roster (the Organiser's, an unused pre-gen), Make
 * primary (the table runner's crawler), Move to your Training Bay and Delete…
 * (your own, or the table runner's crawler). Assign to … and Take off the
 * roster land at once with Undo in the toast; the rest ask first through one
 * shared confirm (`useConfirm`). Their words live in `useRowActions` and
 * `lib/games/rowActionCopy.ts`.
 */

import { PRODUCT } from 'game-domain/product'
import type { Crawler } from 'game-domain/schemas/crawler'
import type { Mech } from 'game-domain/schemas/mech'
import type { Pilot } from 'game-domain/schemas/pilot'
import { useState } from 'react'
import { AssignPicker } from '../../build/wiring/AssignPicker'
import { FieldError, RosterSkeleton } from '../../components/app'
import { UnitDown } from '../../components/entity/UnitDown'
import type { HeaderMenuItem, LedgerColumn, LedgerRow } from '../../components/index'
import {
  Button,
  HeaderMenu,
  Ledger,
  SlabSection,
  Stat,
  TechLevel,
  Text,
} from '../../components/index'
import type { UnitRow } from '../../components/shared/UnitRow'
import { useConfirm } from '../../components/shared/useConfirm'
import { useGo } from '../../components/shared/useGo'
import { resolveClass } from '../../lib/classRef'
import { useServerAction } from '../../lib/connection/useServerAction'
import { useCrawlers, useHydrateEntities, useMechs, usePilots } from '../../lib/entities'
import type { RosterRow } from '../../lib/games/gameRoster'
import {
  ADD_CREW_ANCHOR,
  bodyIdOf,
  crawlerRows,
  groupColumn,
  ownableRows,
  rosterSheetHref,
  tableCapabilities,
} from '../../lib/games/gameRoster'
import { gauge, pool } from '../../lib/units/crewPair'
import { techLevelReading, VITAL } from '../../lib/units/readings'
import { newInGameHref } from '../../lib/wizard/fromGame'
import { playGamesCopy } from '../../messages/play-games'
import { useGameListing } from '../../replica/gameListing'
import { useGamesCall, useViewerId } from '../../replica/roomCalls'
import { useUnits } from '../../replica/units'
import { useTableRead } from '../../replica/useTable'
import { AddFromTrainingBay } from './AddFromTrainingBay'
import { AssignToPilot } from './AssignToPilot'
import { crawlerVitals, readCrawler } from './crawlerReading.model'
import { OwnerSeal } from './OwnerSeal'
import type { SeatRow } from './seatRows.model'
import { pilotMechIds, seatRows } from './seatRows.model'
import { useRowActions } from './useRowActions'

/**
 * A pilot's face on the roster (E10, C11): their photo, else their Class's
 * art, and their Class as a relation chip. Other rows draw as they were.
 */
type GameRosterProps = {
  gameId: string
  /** The Game's name, for the confirms that name it; null while unknown. */
  gameName: string | null
  /**
   * The pilots a template Game came with, where the viewer organises it: an
   * unassigned one's menu offers Take off the roster (LG4-20).
   */
  pregens?: readonly string[] | undefined
}

export function GameRoster({ gameId, gameName, pregens }: GameRosterProps) {
  // One confirm for every row verb; see `useRowActions`.
  const { confirm, dialog: confirmDialog } = useConfirm()
  const rowActions = useRowActions(confirm, gameId)
  // The mech "Assign to a Pilot…" is open for.
  const [pairing, setPairing] = useState<{ id: string; name: string } | null>(null)
  // The pilot "Change Mech…" is open for, and the Mech they fly now.
  const [meching, setMeching] = useState<{ id: string; flies: string | undefined } | null>(null)
  const softLinks = useUnits((s) => s.softLinks)
  const go = useGo()

  const members = useTableRead('games.members', { gameId })
  const listing = useGameListing(gameId)
  // The pilots' HP: the server derives every crewmate's max (ADR-038 §4).
  const vitals = useTableRead('crew.vitals', { gameId })
  // Where each Pilot is, as Mediate reads it: aboard their Mech, or on foot (r7 C9).
  const seated = useTableRead('seats.forGame', { gameId })

  const makePrimary = useServerAction(useGamesCall('games.setPrimaryCrawler'), {
    failure: playGamesCopy('primaryCrawlerFailed'),
  })
  const busy = makePrimary.pending
  const error = makePrimary.error

  // Local copies decide what opens without a round trip, so the list needs
  // the local stores hydrated even though the listing itself is remote.
  useHydrateEntities(['pilot', 'mech', 'crawler', 'softLink'])
  const localPilots: Pilot[] = usePilots()
  const localMechs: Mech[] = useMechs()
  const localCrawlers: Crawler[] = useCrawlers()

  const viewerId = useViewerId()
  const roster = members ?? []
  const caps = tableCapabilities({
    viewerId,
    members: roster,
    crawlerCount: listing?.crawlers.length ?? 0,
  })

  const pilots = ownableRows({
    kind: 'pilot',
    rows: listing?.pilots ?? [],
    viewerId,
    members: roster,
    localIds: new Set(localPilots.map((p) => p.id)),
  })
  // A piloted mech rides its pilot's row (`rowChips`) only, where it is held
  // as its pilot is: both one member's, or both free, as a template's pairs
  // arrive (MD2-10; assigning the pilot takes the mech with them). Held
  // otherwise it keeps a row of its own, so its seal or menu can set it right.
  const idOf = (row: { appId: string | null; body: unknown }) =>
    row.appId ?? bodyIdOf(row.body) ?? ''
  const holderOf = new Map((listing?.pilots ?? []).map((p) => [idOf(p), p.ownerId]))
  // The Pilot each Mech is listed under: the one aboard it, else its assigned one (r8 C5).
  const pilotOf = new Map(
    listing === undefined
      ? []
      : [...pilotMechIds(listing, vitals)].flatMap(([pilot, mech]) =>
          mech === null ? [] : [[mech, pilot] as const]
        )
  )
  const ridesItsPilot = (m: { appId: string | null; body: unknown; ownerId: string | null }) => {
    const pilot = pilotOf.get(idOf(m))
    return pilot !== undefined && holderOf.has(pilot) && holderOf.get(pilot) === m.ownerId
  }
  const mechs = ownableRows({
    kind: 'mech',
    rows: (listing?.mechs ?? []).filter((m) => !ridesItsPilot(m)),
    viewerId,
    members: roster,
    localIds: new Set(localMechs.map((m) => m.id)),
  })
  const crawlers = crawlerRows({
    rows: listing?.crawlers ?? [],
    tableRunner: caps.tableRunner,
    localIds: new Set(localCrawlers.map((c) => c.id)),
    primaryCrawlerId: listing?.primaryCrawlerId ?? null,
  })
  // The seats are no section of their own: each pilot's HP and mech ride its row, the
  // head counts the assigned ones, the crawler's row its vitals.
  const seats =
    listing === undefined || members === undefined
      ? null
      : seatRows(listing, members, viewerId, vitals)
  const seatOf = new Map<string, SeatRow>(seats?.rows.map((seat) => [seat.key, seat]) ?? [])
  const crawlerOf = new Map((listing?.crawlers ?? []).map((c) => [c._id as string, readCrawler(c)]))

  /**
   * A row's readings and linked units: a pilot's seat (HP, its mech), a
   * crawler's vitals, a mech's Tech Level; an assigned mech or crawler always
   * shows its TL.
   */
  function rowChips(row: RosterRow): Pick<Parameters<typeof UnitRow>[0], 'readings' | 'linked'> {
    if (row.kind === 'crawler') {
      const reading = crawlerOf.get(row.serverId)
      return reading ? { readings: crawlerVitals(reading) } : {}
    }
    if (row.kind === 'mech') {
      // A mech on its own row reads its vitals as one
      // riding its pilot's row does, in the same order: TL, SP, EP, Heat.
      const live = vitals?.mechs.find((m) => m._id === row.serverId)
      return live == null
        ? {}
        : {
            readings: [
              ...techLevelReading(live.techLevel),
              ...pool(VITAL.sp, live.currentSP, live.maxSP),
              ...pool(VITAL.ep, live.currentEP, live.maxEP),
              ...gauge(VITAL.heat, live.currentHeat, live.maxHeat),
            ],
          }
    }
    if (row.kind !== 'pilot') return {}
    const seat = seatOf.get(row.serverId)
    if (!seat?.pilot) return {}
    const { mech, mechHref } = seat.pilot
    const live = vitals?.pilots.find((p) => p._id === row.serverId)
    const mechLive =
      live?.mechId == null
        ? undefined
        : vitals?.mechs.find((m) => (m.linkId ?? m._id) === live.mechId)
    return {
      ...(seat.hp === null ? {} : { readings: [{ label: playGamesCopy('hp'), value: seat.hp }] }),
      // The mech the pilot is assigned, its header-only Mini opening its sheet,
      // never a chip, its live readings its chips;
      // on foot there is none.
      ...(mech === null
        ? {}
        : {
            linked: [
              {
                key: 'mech',
                kind: 'mech' as const,
                name: mech,
                href: mechHref ?? undefined,
                readings: mechLive
                  ? [
                      ...techLevelReading(mechLive.techLevel),
                      ...pool(VITAL.sp, mechLive.currentSP, mechLive.maxSP),
                      ...pool(VITAL.ep, mechLive.currentEP, mechLive.maxEP),
                      ...gauge(VITAL.heat, mechLive.currentHeat, mechLive.maxHeat),
                    ]
                  : [],
              },
            ],
          }),
    }
  }

  /**
   * A row's verbs about its place at this table, in its ⋯ menu: the Compact
   * itself opens the sheet in Build, where everything else about a unit is done.
   */
  function rowMenu(row: RosterRow): HeaderMenuItem[][] {
    const act = (run: () => void) => (busy ? undefined : run)
    const verbs: HeaderMenuItem[] = [
      { id: 'open', label: playGamesCopy('openSheet'), onSelect: () => go(rosterSheetHref(row)) },
    ]
    // Taking a free one is the row's Assign to me button (`OwnerSeal`), and
    // the menu says it in the same words (r3 L3); the table runner's own row
    // of that name is among their Assign to… rows below.
    if (row.can.assignSelf && !row.can.assignTo.some((member) => member.userId === viewerId)) {
      verbs.push({
        id: 'assign-self',
        label: playGamesCopy('assignToMe'),
        onSelect: act(() => rowActions.assignSelf(row)),
      })
    }
    // Any holder may hand back, not just the table runner: ADR-030 §4 makes an
    // assignment voluntary outward, and the confirm promises this way back out.
    if (row.can.unassign) {
      verbs.push({
        id: 'unassign',
        label: playGamesCopy('unassign'),
        onSelect: act(() => rowActions.unassign(row)),
      })
    }
    // Pair your mech with a pilot of yours here: the link is the mech's to
    // draw, so only on one this browser holds (ADR-037).
    // And from the pilot's side: the Mech they fly, changed without opening
    // their sheet (`AssignPicker`, which also offers your Training Bay's).
    if (row.kind === 'pilot' && row.owner?.mine === true && row.localId !== null) {
      const pilotId = row.localId
      const flies = softLinks.find((l) => l.type === 'mech-to-pilot' && l.to.id === pilotId)
      verbs.push({
        id: 'change-mech',
        label: playGamesCopy(flies === undefined ? 'assignAMech' : 'changeMech'),
        onSelect: act(() => setMeching({ id: pilotId, flies: flies?.from.id })),
      })
    }
    if (row.kind === 'mech' && row.owner?.mine === true && row.localId !== null) {
      const mech = { id: row.localId, name: row.name }
      verbs.push({
        id: 'assign-pilot',
        label: playGamesCopy('assignToAPilot'),
        onSelect: act(() => setPairing(mech)),
      })
    }
    if (row.can.makePrimary) {
      verbs.push({
        id: 'primary',
        label: playGamesCopy('makePrimary'),
        onSelect: act(
          () =>
            void makePrimary.run({
              gameId: gameId,
              crawlerId: row.serverId,
            })
        ),
      })
    }
    // An unused pre-gen leaves the roster for the Organiser's Training Bay,
    // its mech with it (LG4-20): at once, with Undo in the toast.
    if (row.kind === 'pilot' && row.owner?.unassigned && pregens?.includes(row.serverId)) {
      const pilotId = row.appId ?? bodyIdOf(row.body) ?? row.serverId
      const flown = (listing?.mechs ?? []).find(
        (m) => pilotOf.get(idOf(m)) === pilotId && m.ownerId === null
      )
      const mech =
        flown === undefined
          ? null
          : { id: flown._id, name: String((flown.body as { name?: unknown }).name ?? '') }
      verbs.push({
        id: 'off-roster',
        label: playGamesCopy('takeOffRoster'),
        onSelect: act(() => rowActions.takeOffRoster(row, mech)),
      })
    }
    // The move out (ADR-037): your own pilot or mech, or (for the table
    // runner) a crawler, once this browser holds the copy the move is made on.
    if (row.can.removeFromGame && row.localId !== null) {
      verbs.push({
        id: 'remove',
        label: playGamesCopy('moveToYour', { build: PRODUCT.build }),
        onSelect: act(() => rowActions.removeFromGame(row, gameName)),
      })
    }
    // Leaving the table's roster for good: your own build, or (for the table
    // runner) the crawler. Copying is Build's.
    const danger: HeaderMenuItem[] = []
    if (row.can.delete || row.can.scrap) {
      danger.push({
        id: 'delete',
        label: playGamesCopy('delete2'),
        tone: 'danger',
        onSelect: act(() => (row.can.delete ? rowActions.remove(row) : rowActions.scrap(row))),
      })
    }
    // The table runner places it with anyone in the Game (ADR-030 §4).
    const assign: HeaderMenuItem[] = row.can.assignTo.map((member) => {
      const self = member.userId === viewerId
      return {
        id: `assign-${member.userId}`,
        label: self
          ? playGamesCopy('assignToMe')
          : playGamesCopy('assignTo', { name: member.displayName }),
        onSelect: act(() => rowActions.assignTo(row, member, self)),
      }
    })
    return [verbs, assign, danger]
  }

  // The crew as ONE manifest, a line a
  // unit under the columns the table reads — who holds it, and the numbers
  // Play spends. Its ⋯ menu rides the row, as a Compact's does.
  const MANIFEST: readonly LedgerColumn[] = [
    // A phone drops Member so HP and SP never clip: there the holder's name
    // rides the unit's quiet line (`su-open__phone-only`, r4 B8).
    { key: 'who', label: playGamesCopy('member'), kind: 'text' },
    { key: 'tl', label: playGamesCopy('tl'), title: playGamesCopy('techLevel') },
    { key: 'hp', label: 'HP', phone: true },
    { key: 'sp', label: 'SP', phone: true },
    { key: 'ep', label: 'EP' },
    { key: 'heat', label: 'Heat' },
  ]
  const readingOf = (
    chips: Pick<Parameters<typeof UnitRow>[0], 'readings' | 'linked'>,
    label: string
  ) => chips.readings?.find((reading) => reading.label === label)?.value ?? ''
  const classNameOf = (row: RosterRow) =>
    row.kind === 'pilot' && typeof row.body.classRef === 'string'
      ? (resolveClass(row.body.classRef)?.name ?? '')
      : ''
  function manifestRow(row: RosterRow): LedgerRow {
    const chips = rowChips(row)
    const linked = chips.linked?.[0]
    const mech = linked?.readings ?? []
    const mechOf = (label: string) => mech.find((reading) => reading.label === label)?.value ?? ''
    const tl = readingOf(chips, 'TL') || mechOf('TL')
    const ids = [row.serverId, row.appId, row.localId]
    const at = seated?.find((one) => ids.includes(one.pilotId))
    const where =
      linked?.name === undefined
        ? ''
        : seated === undefined
          ? linked.name
          : at?.mount.kind === 'boarded'
            ? playGamesCopy('aboardMech', { mech: linked.name })
            : playGamesCopy('mechParked', { mech: linked.name })
    const wears = [classNameOf(row), where].filter(Boolean).join(' · ')
    // Who holds it, kept beside the name where a phone drops the Member column (r4 B8).
    const holder =
      row.kind !== 'crawler' && row.owner != null && !row.owner.unassigned ? row.owner.label : null
    return {
      id: row.serverId,
      // A pilot's callsign, then their name (`pilotLabel`, in `ownableRows`).
      name: row.name,
      href: rosterSheetHref(row),
      // A pilot's line wears their Class, then where they are: aboard, or on foot, the Mech parked.
      meta:
        wears === '' && holder === null ? undefined : (
          <>
            {wears}
            {holder !== null && (
              <span className="su-open__phone-only">{wears === '' ? holder : ` · ${holder}`}</span>
            )}
          </>
        ),
      stamp: (
        <>
          {row.primary && <Stat size="mini" label={playGamesCopy('primary')} />}
          {/* A unit at 0 SP or 0 HP says Down and what it needs (r6 C6). */}
          <UnitDown readings={[...(chips.readings ?? []), ...mech]} />
          {/* A free one's seal is its Assign to me button: a row of yours says
              Mine in its Member column, once (R59). */}
          {row.owner?.unassigned && (
            <OwnerSeal
              owner={row.owner}
              name={row.name}
              assignable={row.can.assignSelf}
              disabled={busy}
              onAssign={() => rowActions.assignSelf(row)}
            />
          )}
          <HeaderMenu
            variant="overflow"
            trigger={null}
            label={playGamesCopy('moreFor', { name: row.name })}
            sections={rowMenu(row)}
          />
        </>
      ),
      cells: [
        row.kind === 'crawler' ? (
          playGamesCopy('crawlerGroup')
        ) : (
          // A long account name keeps to its column (one line, cut, whole on hover)
          // so it never squeezes the pilot's own line beside it.
          <span key="who" className="su-play-crew__who" title={row.owner?.label ?? ''}>
            {row.owner?.label ?? ''}
          </span>
        ),
        tl === '' ? '' : <TechLevel key="tl" level={tl} />,
        readingOf(chips, 'HP'),
        readingOf(chips, 'SP') || mechOf('SP'),
        readingOf(chips, 'EP') || mechOf('EP'),
        readingOf(chips, 'Heat') || mechOf('Heat'),
      ],
    }
  }

  /** Each kind's rows, yours first, then everyone else's. */
  const ordered = (rows: readonly RosterRow[]) => {
    const { yours, others } = groupColumn(rows)
    return [...yours, ...others]
  }
  const loading = listing === undefined || members === undefined

  const newButtons = (
    <>
      {caps.canAddCrew && (
        <Button href={newInGameHref('/pilots/new', gameId)} variant="default" size="compact">
          {playGamesCopy('newPilot')}
        </Button>
      )}
      {caps.canAddCrew && (
        <Button href={newInGameHref('/mechs/new', gameId)} variant="default" size="compact">
          {playGamesCopy('newMech')}
        </Button>
      )}
      {caps.canRaiseCrawler && !caps.hasCrawler && (
        <Button href={newInGameHref('/crawlers/new', gameId)} variant="default" size="compact">
          {playGamesCopy('newCrawler')}
        </Button>
      )}
      {caps.canAddCrew && (
        <AddFromTrainingBay
          gameId={gameId}
          gameName={gameName}
          crawler={caps.canRaiseCrawler && !caps.hasCrawler}
          confirm={confirm}
        />
      )}
    </>
  )
  const note =
    error !== null ? (
      <FieldError>{error}</FieldError>
    ) : !caps.canAddCrew && caps.addCrewBlocked !== null && !loading ? (
      <Text variant="hint">{caps.addCrewBlocked}</Text>
    ) : undefined

  return (
    <>
      {loading ? (
        <SlabSection as="h2" id="crew-heading" title={playGamesCopy('crew')} actions={newButtons}>
          <RosterSkeleton label={playGamesCopy('theCrew')} />
        </SlabSection>
      ) : (
        // The crew manifest IS the section
        // — its head is the label on the rule, with the seats on it and the
        // column labels at its end, so the "+ New…" buttons follow the rows on
        // their own line: the crew leads, the way to grow it under it (the
        // page's one rust button stays the band's).
        <div className="su-play-crew">
          <Ledger
            open
            as="h2"
            title={playGamesCopy('crew')}
            {...(seats !== null && seats.total > 0
              ? {
                  tally: {
                    label: playGamesCopy('seats'),
                    value: seats.claimed,
                    max: seats.total,
                    title: playGamesCopy('seatsMeans', {
                      claimed: seats.claimed,
                      total: seats.total,
                    }),
                  },
                }
              : {})}
            lead={note}
            columns={MANIFEST}
            groups={[
              { key: 'pilots', rows: [...ordered(pilots).map(manifestRow)] },
              {
                key: 'mechs',
                label: playGamesCopy('mechsGroup'),
                rows: ordered(mechs).map(manifestRow),
              },
              {
                key: 'crawlers',
                label: playGamesCopy('crawlerGroup'),
                rows: [...ordered(crawlers).map(manifestRow)],
              },
            ]}
            empty={playGamesCopy('nobodyHasBroughtAUnit')}
          />
          <div className="su-open__controls" id={ADD_CREW_ANCHOR}>
            {newButtons}
          </div>
        </div>
      )}

      <AssignToPilot gameId={gameId} mech={pairing} onClose={() => setPairing(null)} />
      {meching !== null && (
        <AssignPicker
          subject={{ type: 'pilot', id: meching.id }}
          container={{ kind: 'game', gameId }}
          pick="mech"
          filled={meching.flies !== undefined}
          exclude={meching.flies === undefined ? [] : [meching.flies]}
          control={{ open: true, onClose: () => setMeching(null) }}
        />
      )}
      {confirmDialog}
    </>
  )
}
