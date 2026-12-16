import type { EntityKind } from 'game-domain/entityKinds'
import type { LinkShape } from 'game-domain/links/linkRules'
import { memberName } from 'game-domain/memberName'
import { parseCrawlerTechLevel } from 'salvageunion-reference/rules'
import type { GameStore, UnitRow } from './game/store'
import { fromJson } from './game/store'
import { unitName } from './game/units'

/**
 * What a room publishes to the shared database (ADR-032, ADR-061): one row
 * per thing its owner shared by link, and one per pattern also shared on the
 * Reference. Worked out here, with the room's links and names in reach, so
 * the Worker serves the rows as written (`../worker/shared/publicSheets.ts`)
 * and decides nothing.
 *
 * - **One container.** A room's units are one Shelf or one Game, so every
 *   link end found in it is in the same container (ADR-037).
 * - **Withheld by kind.** A linked unit that is not shared itself is named by
 *   its kind alone, never its id or name.
 * - **Never a unit on its way out.** A leased unit is the room it is going
 *   to's to publish, so the two never write its row at once.
 */

type PublishedKind = EntityKind | 'pattern'

/** One shared thing's row: its page as a stranger reads it, and its link preview. */
export type PublishedSheet = {
  kind: PublishedKind
  appId: string
  ownerId: string | null
  page: unknown
  preview: {
    kind: PublishedKind
    body: unknown
    ownerName: string | null
    gameName: string | null
    mechChassisRef?: string | null
    /** A pilot's crawler's stored Tech Level: it sets their max HP/AP (Stat Training). */
    crawlerTechLevel?: number | null
    /** A mech's pilot's abilities, as its page carries them (Beefcake). */
    pilotAbilities?: string[]
  }
}

/** One pattern listed on the Reference as Homebrew. */
export type PublishedPattern = {
  appId: string
  ownerId: string
  chassisRef: string | null
  name: string
  body: unknown
  madeBy: string
  sharedAt: number | null
}

/**
 * A Game room's place in the other rooms' lists (`../worker/shared/games.ts`):
 * its name and Mediator, who is in it, the invite code that opens it now,
 * and how many of each unit it holds (the metrics' totals); `game` is null
 * once the room is wiped, so its rows go.
 */
export type PublishedRoster = {
  gameId: string
  game: {
    name: string
    /** What the Game says of itself on its invite (ADR-067 §3). */
    description?: string | null
    mediatedBy: string | null
    members: { discordId: string; mediator: boolean }[]
    invite: string | null
    units: UnitTotals
  } | null
}

/** How many of each unit a room holds. */
export type UnitTotals = Record<'pilots' | 'mechs' | 'crawlers' | 'npcs', number>

/** Count `units` by kind: an account's row in the metrics, and a Game's. */
export function unitTotals(units: readonly { kind: EntityKind }[]): UnitTotals {
  const count = (kind: EntityKind) => units.filter((u) => u.kind === kind).length
  return {
    pilots: count('pilot'),
    mechs: count('mech'),
    crawlers: count('crawler'),
    npcs: count('npc'),
  }
}

/** One pattern its maker shared with one Game's crew (ADR-032 §7). */
export type PublishedCrewPattern = {
  appId: string
  ownerId: string
  gameId: string
  body: unknown
  madeBy: string
  sharedAt: number | null
}

/** Everything one room publishes; a Game room its roster too, and only a Shelf has patterns to share with a crew. */
export type Published = {
  sheets: PublishedSheet[]
  homebrew: PublishedPattern[]
  roster?: PublishedRoster
  crew?: PublishedCrewPattern[]
}

/** Whose room it is, a Game (by name) or a Shelf (by its player), and each person's display name. */
type PublishContext = {
  place: { kind: 'game'; name: string } | { kind: 'shelf'; owner: string }
  nameOf: (discordId: string) => string | null
}

const KIND_NAMES: Record<EntityKind, string> = {
  pilot: 'Pilot',
  mech: 'Mech',
  crawler: 'Crawler',
  npc: 'NPC',
}

/** What an account room publishes: its player's shared units and patterns; nothing before it is claimed. */
export function shelfPublished(store: GameStore): Published {
  const account = store.rows(
    'select discord_id, coalesce(display_name, discord_name) as shown from account where id = 1'
  )[0]
  if (account === undefined) return { sheets: [], homebrew: [] }
  const owner = String(account.discord_id)
  // The name the player shows everywhere (`shownProfile`): their own, else Discord's.
  const name = account.shown === null ? null : String(account.shown)
  return published(store, {
    place: { kind: 'shelf', owner },
    nameOf: (discordId) => (discordId === owner ? name : null),
  })
}

/** What a Game room publishes: its roster and shared units, named by it; nothing once it is wiped. */
export function gamePublished(store: GameStore, gameId: string): Published {
  const game = store.game()
  if (game === null) return { sheets: [], homebrew: [], roster: { gameId, game: null } }
  const members = store.members()
  const mediator = members.find((m) => m.mediator)
  // An ending Game opens to nobody new, so its code is not filed.
  const invite =
    game.disbandingAt === null
      ? store.rows(
          'select code from invites where revoked_at is null order by created_at desc, rowid desc limit 1'
        )[0]
      : undefined
  return {
    ...published(store, {
      place: { kind: 'game', name: game.name },
      nameOf: (discordId) => store.member(discordId)?.displayName ?? null,
    }),
    roster: {
      gameId,
      game: {
        name: game.name,
        description: game.description,
        // A Mediator with no name goes by their joining order, as the Members list names them (r6 C11).
        mediatedBy:
          mediator === undefined
            ? null
            : memberName(mediator.displayName, members.indexOf(mediator)),
        members: members.map((m) => ({
          discordId: m.userId,
          mediator: m.mediator,
        })),
        invite: invite === undefined ? null : String(invite.code),
        units: unitTotals(store.units()),
      },
    },
  }
}

/** Every shared unit's row, and, on a Shelf, every shared pattern's and Homebrew listing. */
function published(store: GameStore, context: PublishContext): Published {
  const units = new Map(store.units().map((unit) => [unit.id, unit]))
  const sheets: PublishedSheet[] = []
  for (const unit of units.values()) {
    if (!unit.publicRead || unit.leaseId !== null) continue
    sheets.push(sheetOf(store, units, unit, context))
  }
  if (context.place.kind !== 'shelf') return { sheets, homebrew: [] }
  const { patterns, homebrew, crew } = patternsOf(store, context.place.owner, context)
  return { sheets: [...sheets, ...patterns], homebrew, crew }
}

function sheetOf(
  store: GameStore,
  units: Map<string, UnitRow>,
  unit: UnitRow,
  context: PublishContext
): PublishedSheet {
  const links: LinkShape[] = []
  const linked = new Map<string, { kind: EntityKind; id: string; name: string; body: unknown }>()
  const withheld = new Map<string, { kind: EntityKind }>()
  for (const link of store.linksTouching(unit.id)) {
    const far = link.from.id === unit.id ? link.to : link.from
    // An NPC's crew link is its own page's, not the crawler's (ADR-044).
    if (far.type === 'npc') continue
    const target = units.get(far.id)
    if (target === undefined || target.kind !== far.type) continue
    const key = `${far.type}:${far.id}`
    if (target.publicRead) {
      links.push({ type: link.type, from: link.from, to: link.to })
      linked.set(key, {
        kind: target.kind,
        id: target.id,
        name: unitName(target) ?? KIND_NAMES[target.kind],
        body: target.body,
      })
    } else {
      withheld.set(key, { kind: target.kind })
    }
  }
  const ownerName = unit.ownerId === null ? null : context.nameOf(unit.ownerId)
  const flying =
    unit.kind === 'mech'
      ? { pilotAbilities: pilotAbilities(store, units, unit, context.place.kind === 'game') }
      : {}
  return {
    kind: unit.kind,
    appId: unit.id,
    ownerId: unit.ownerId,
    page: {
      kind: unit.kind,
      appId: unit.id,
      body: unit.body,
      ...flying,
      ...(unit.kind === 'npc' ? { madeBy: ownerName ?? 'a player' } : {}),
      links,
      linked: [...linked.values()],
      withheld: [...withheld.values()],
    },
    preview: {
      kind: unit.kind,
      body: unit.body,
      ownerName,
      gameName: context.place.kind === 'game' ? context.place.name : null,
      ...(unit.kind === 'pilot'
        ? {
            mechChassisRef: sharedMechOf(store, units, unit),
            crawlerTechLevel: crawlerTechLevelOf(store, units, unit),
          }
        : {}),
      ...flying,
    },
  }
}

/**
 * The abilities of the pilot flying this mech, for its maxima (ADR-029):
 * passed on when the pilot is the mech owner's own, unassigned in the same
 * Game, or shared itself, so a link drawn to a stranger's pilot reads none.
 */
function pilotAbilities(
  store: GameStore,
  units: Map<string, UnitRow>,
  mech: UnitRow,
  inGame: boolean
): string[] {
  const link = store
    .linksTouching(mech.id)
    .find((l) => l.type === 'mech-to-pilot' && l.from.id === mech.id)
  const pilot = link === undefined ? undefined : units.get(link.to.id)
  if (pilot === undefined || pilot.kind !== 'pilot') return []
  const sameOwner = pilot.ownerId !== null && pilot.ownerId === mech.ownerId
  const unassignedInGame = pilot.ownerId === null && inGame
  if (!sameOwner && !unassignedInGame && !pilot.publicRead) return []
  const abilities = pilot.body.abilities
  return Array.isArray(abilities) ? abilities.filter((a): a is string => typeof a === 'string') : []
}

/** A pilot's mech, as its chassis slug, only when that mech is shared itself. */
function sharedMechOf(
  store: GameStore,
  units: Map<string, UnitRow>,
  pilot: UnitRow
): string | null {
  for (const link of store.linksTouching(pilot.id)) {
    if (link.type !== 'mech-to-pilot') continue
    const far = link.from.id === pilot.id ? link.to : link.from
    const mech = units.get(far.id)
    if (mech === undefined || mech.kind !== 'mech' || !mech.publicRead) continue
    const chassisRef = mech.body.chassisRef
    if (typeof chassisRef === 'string' && chassisRef.length > 0) return chassisRef
  }
  return null
}

/** The stored Tech Level of the crawler a pilot crews (`pilot-to-crawler`), or null. */
function crawlerTechLevelOf(
  store: GameStore,
  units: Map<string, UnitRow>,
  pilot: UnitRow
): number | null {
  for (const link of store.linksTouching(pilot.id)) {
    if (link.type !== 'pilot-to-crawler') continue
    const crawler = units.get(link.from.id === pilot.id ? link.to.id : link.from.id)
    const techLevel =
      crawler?.kind === 'crawler' ? parseCrawlerTechLevel(crawler.body.techLevel) : undefined
    if (techLevel !== undefined) return techLevel
  }
  return null
}

type PatternExtra = {
  publicRead?: boolean
  sharedAt?: number
  builtCount?: number
  homebrew?: boolean
  gameId?: string | null
}

/**
 * A Shelf's shared patterns: by link, a page and a preview; on the Reference
 * too, a Homebrew listing (held only while shared by link); with a Game, a
 * row its crew reads. A Game room keeps no patterns.
 */
function patternsOf(
  store: GameStore,
  ownerId: string,
  context: PublishContext
): { patterns: PublishedSheet[]; homebrew: PublishedPattern[]; crew: PublishedCrewPattern[] } {
  const madeBy = context.nameOf(ownerId) ?? 'a player'
  const patterns: PublishedSheet[] = []
  const homebrew: PublishedPattern[] = []
  const crew: PublishedCrewPattern[] = []
  const rows = store.rows(
    "select app_id, body, extra from records where tbl = 'patterns' order by app_id"
  )
  for (const row of rows) {
    const extra = fromJson<PatternExtra>(row.extra)
    const appId = String(row.app_id)
    const body = fromJson<Record<string, unknown>>(row.body)
    const sharedAt = extra.sharedAt ?? null
    if (extra.publicRead !== true) {
      const gameId = extra.gameId ?? null
      if (gameId !== null) crew.push({ appId, ownerId, gameId, body, madeBy, sharedAt })
      continue
    }
    patterns.push({
      kind: 'pattern',
      appId,
      ownerId,
      page: {
        appId,
        body,
        madeBy,
        sharedAt,
        builtCount: extra.builtCount ?? 0,
        mine: false,
        visibility: null,
      },
      preview: { kind: 'pattern', body, ownerName: madeBy, gameName: null },
    })
    if (extra.homebrew !== true) continue
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    homebrew.push({
      appId,
      ownerId,
      chassisRef: typeof body.chassisRef === 'string' ? body.chassisRef : null,
      name: name.length > 0 ? name : 'Unnamed',
      body,
      madeBy,
      sharedAt,
    })
  }
  return { patterns, homebrew, crew }
}
