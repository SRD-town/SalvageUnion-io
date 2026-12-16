/**
 * A Game run on Kith (ADR-070): the Kith campaign its Mediator linked it to,
 * read through Kith's gateway (`KITH`, a service binding) as whoever is
 * looking. Kith keeps that table's schedule, answers and recaps; the Game
 * keeps its seats, crew and play. Unbound, unreachable or answering nothing,
 * Kith shows nothing and the Game plays on.
 *
 *   - `kith.table` `{gameId}`: the Kith table as the viewer sees it there, or
 *     null.
 *   - `kith.character` `{gameId}`: a player's pilot goes on their seat there
 *     (its name, and its sheet's address when shared), asked by the page after
 *     it draws the table.
 *   - `kith.link` `{gameId, link}`: the Mediator links a Kith table they run
 *     (its kith.town address), or unlinks it (`link` blank or null). Linking
 *     binds its Discord channel to the Game when the Game has none (as
 *     `/su bind` would).
 *   - `kith.answer` `{gameId, sessionId, intent}`: in, maybe or out for the
 *     Kith table's next session.
 *
 * A new Game gets its Kith.town side on its own (`setUpNewGame`).
 */

import type { BotRelay } from 'game-domain/botWire'
import { publicPath } from 'game-domain/entityKinds'
import { mayBindChannel } from 'game-domain/games/discord'
import { pilotLabelOf } from 'game-domain/pilotLabel'
import type { KithBinding, KithClient, ManagedTable } from 'kithtown/client'
import { KithError, kithCampaignId, kithGateway, managedTable } from 'kithtown/client'
import type { GameActAnswer } from '../../rooms/game/acts'
import { RoomRefusal } from '../../rooms/refusal'
import { bindChannel, bindingBy } from './channelBindings'
import type { SharedDb } from './db'
import { membershipOf } from './games'
import { bindablePlaces } from './launchBinding'

/** What linking, or answering, refuses with: the player's words. */
const KITH_REFUSALS = {
  notALink: 'That is not a Kith.town table’s address: copy it from the table’s page on kith.town.',
  unreachable: 'Kith.town can’t be reached just now: try again in a moment.',
  notFound: 'Kith.town has no such table you can see, or can’t be reached just now.',
  notYours: 'Only someone who runs that table on Kith.town can link this Game to it.',
  notMediator: 'Only the Game’s Mediator can link it to Kith.',
  notLinked: 'This Game is not linked to a Kith.town table.',
  notNext: 'That is not the Kith.town table’s next session.',
  notInGame: 'That Game could not be found, or you are not in it.',
} as const

export type KithIntent = 'in' | 'maybe' | 'out'

/** Kith's limit on a character's name (CHARACTER_LIMITS in Kith's hub/characters.ts). */
const KITH_NAME_LIMIT = 80

/** salvageunion.io, where a shared pilot's sheet is read. */
const SITE_ORIGIN = 'https://salvageunion.io'

/** What these calls reach: the shared database, a Game's room, and Kith. */
export type KithDeps = {
  db: SharedDb
  game(gameId: string): {
    act(actor: string, name: 'units', args: never): Promise<GameActAnswer<unknown>>
  }
  /** Kith's gateway (`wrangler.jsonc` `KITH`); unbound, a Game plays on without Kith. */
  kith: KithBinding | undefined
  /** The bot's relay, which says what channels the Mediator can see. */
  bot: BotRelay | undefined
  /** Work to finish after the answer (`waitUntil`); unset, it is awaited. */
  defer?: ((work: Promise<unknown>) => void) | undefined
}

type Caller = { discordId: string }

/** How long a call to Kith may take before Kith counts as away. */
const KITH_TIMEOUT_MS = 8_000

/** How long a new Game's Kith.town setup waits before its one retry. */
const SETUP_RETRY_MS = 3_000

/** Kith's gateway as these calls ask it, as `viewer`: a call that outlasts the timeout fails. */
function gateway(kith: KithBinding, viewer: string): KithClient {
  return kithGateway(
    {
      fetch: (request) =>
        new Promise<Response>((resolve, reject) => {
          const timer = setTimeout(
            () => reject(new Error('Kith.town did not answer in time')),
            KITH_TIMEOUT_MS
          )
          kith
            .fetch(request)
            .then(resolve, reject)
            .finally(() => clearTimeout(timer))
        }),
    },
    viewer
  )
}

/** The Kith campaign a Game is linked to, or null. */
async function kithLinkOf(db: SharedDb, gameId: string): Promise<string | null> {
  const row = await db
    .prepare('select kith_campaign_id from kith_links where game_id = ?1')
    .bind(gameId)
    .first<{ kith_campaign_id: string }>()
  return row?.kith_campaign_id ?? null
}

/** A Kith table as `client` sees it, or null: Kith away or refusing leaves the Game without it. */
const tableOf = (client: KithClient, campaignId: string) =>
  managedTable(client, campaignId).catch(() => null)

/** The Game's name as its shared row has it, written when the room publishes. */
async function gameName(db: SharedDb, gameId: string): Promise<string> {
  const row = await db
    .prepare('select name from games where game_id = ?1')
    .bind(gameId)
    .first<{ name: string }>()
  if (row === null) throw new RoomRefusal(KITH_REFUSALS.notInGame)
  return row.name
}

async function member(db: SharedDb, gameId: string, who: Caller) {
  const found = await membershipOf(db, gameId, who.discordId)
  if (found === null) throw new RoomRefusal(KITH_REFUSALS.notInGame)
  return found
}

/**
 * Bind the Kith table's Discord channel to the Game as its Mediator links it,
 * once: the binding `/su bind` writes, so an unbind afterwards holds. Only into a gap: never
 * over a channel the Game already has (one the Mediator picked by hand stays),
 * never taking a channel (or its category) another Game or somebody's solo
 * play holds, and only
 * a channel the bot says, now, the Mediator can see (`bindablePlaces`, as the
 * picker asks). Best effort: a Game plays on whether or not it is bound.
 */
async function bindKithChannel(
  deps: KithDeps,
  who: Caller,
  gameId: string,
  table: ManagedTable | null
): Promise<void> {
  if (table === null || !table.runs || table.channel === null) return
  const { channelId } = table.channel
  try {
    if ((await bindingBy(deps.db, 'game', gameId)) !== null) return
    if ((await bindingBy(deps.db, 'channel', channelId)) !== null) return
    const { servers } = await bindablePlaces(deps.bot, who.discordId)
    for (const server of servers) {
      const channel = server.channels.find((c) => c.channelId === channelId)
      if (channel === undefined) continue
      // Binding into a category another Game holds would take it from that Game.
      if (channel.categoryId !== null) {
        const held = await deps.db
          .prepare(
            'select 1 as yes from channel_bindings where category_id = ?1 and game_id is not null and game_id != ?2'
          )
          .bind(channel.categoryId, gameId)
          .first<{ yes: number }>()
        if (held !== null) return
      }
      await bindChannel(deps.db, who.discordId, {
        channelId,
        gameId,
        channelName: channel.name,
        categoryId: channel.categoryId,
        guildId: server.guildId,
      })
      return
    }
  } catch (error) {
    console.warn('[kith] binding the Kith table’s channel failed', error)
  }
}

/** The viewer's pilot in the Game, as Kith's roster shows it: its name, and its sheet when shared. */
async function pilotOf(
  deps: KithDeps,
  who: Caller,
  gameId: string
): Promise<{ name: string; sheetUrl: string | null } | null> {
  const answer = await deps.game(gameId).act(who.discordId, 'units', undefined as never)
  if (!answer.ok || !Array.isArray(answer.value)) return null
  const pilot = (answer.value as { id: string; kind: string; ownerId?: string; body: unknown }[])
    .filter((u) => u.kind === 'pilot' && u.ownerId === who.discordId)
    .map((u) => ({ id: u.id, name: pilotLabelOf(u.body as never)?.trim() ?? '' }))
    .find((u) => u.name !== '')
  if (pilot === undefined) return null
  const shared = await deps.db
    .prepare("select 1 as yes from public_sheets where kind = 'pilot' and app_id = ?1")
    .bind(pilot.id)
    .first<{ yes: number }>()
  return {
    name: pilot.name.slice(0, KITH_NAME_LIMIT),
    sheetUrl: shared === null ? null : `${SITE_ORIGIN}${publicPath('pilot', pilot.id, pilot.name)}`,
  }
}

/**
 * Put the viewer's pilot on their player's seat at the Kith table (Jrvs: "name
 * auto, sheet link if shared"), when the seat Kith holds says otherwise: what
 * Kith holds is the record, so a seat cleared or edited there is put right,
 * and a description written there is kept. Nothing for a GM's seat, which
 * holds no character. Best effort: Kith refusing or away changes nothing here.
 */
async function syncKithCharacter(
  deps: KithDeps,
  who: Caller,
  gameId: string,
  campaignId: string,
  client: KithClient
): Promise<void> {
  try {
    const pilot = await pilotOf(deps, who, gameId)
    if (pilot === null) return
    const { roster } = await client.roster(campaignId)
    const seat = roster.find((s) => s.mine && s.role === 'player')
    if (seat === undefined) return
    if (seat.character === pilot.name && seat.sheetUrl === pilot.sheetUrl) return
    await client.character(campaignId, {
      name: pilot.name,
      sheetUrl: pilot.sheetUrl,
      description: seat.description,
    })
  } catch (error) {
    console.warn('[kith] putting a pilot on its Kith seat failed', error)
  }
}

/**
 * The Kith channel of a table this Game was just linked to on Kith's asking
 * (`./kithSite.ts`), bound as a link by hand binds it: best effort, as `who`.
 */
export async function bindLinkedChannel(
  deps: KithDeps,
  who: Caller,
  gameId: string,
  campaignId: string
): Promise<void> {
  if (deps.kith === undefined) return
  try {
    await bindKithChannel(
      deps,
      who,
      gameId,
      await tableOf(gateway(deps.kith, who.discordId), campaignId)
    )
  } catch {
    // Kith away: the Mediator binds the channel by hand, as when the bot was away.
  }
}

/**
 * A Game's Kith side as its page draws it: the Kith campaign it is linked to
 * (null when none), and that table as the viewer sees it there (null when
 * unlinked, when Kith is away, or when it won't show it to this viewer, which
 * `managedTable` does not tell apart).
 */
/** `off`: its Mediator took the Game off Kith.town (`kith_unlinked`), for good. */
export type KithSide = { campaignId: string | null; table: ManagedTable | null; off?: true }

/** `kith.table`: the Kith table the Game is linked to, as the viewer sees it there. */
export async function kithTable(
  deps: KithDeps,
  who: Caller,
  a: { gameId: string }
): Promise<KithSide> {
  await member(deps.db, a.gameId, who)
  const campaignId = await kithLinkOf(deps.db, a.gameId)
  if (campaignId === null) {
    const off = await deps.db
      .prepare('select 1 as off from kith_unlinked where game_id = ?1')
      .bind(a.gameId)
      .first<{ off: number }>()
    return off === null ? { campaignId, table: null } : { campaignId, table: null, off: true }
  }
  if (deps.kith === undefined) return { campaignId, table: null }
  return { campaignId, table: await tableOf(gateway(deps.kith, who.discordId), campaignId) }
}

/** Run `work` after the answer where the Worker can, else now. Never throws. */
function later(deps: Pick<KithDeps, 'defer'>, work: Promise<unknown>): void | Promise<void> {
  const settled = work.then(
    () => undefined,
    () => undefined
  )
  if (deps.defer) deps.defer(settled)
  else return settled
}

/**
 * `kith.character`: put the viewer's pilot on their seat at the Game's Kith
 * table. The page asks it after it draws the table, so the read never waits
 * on it. Answers whether anything was there to try.
 */
export async function kithCharacter(
  deps: KithDeps,
  who: Caller,
  a: { gameId: string }
): Promise<null> {
  await member(deps.db, a.gameId, who)
  const campaignId = await kithLinkOf(deps.db, a.gameId)
  if (campaignId === null || deps.kith === undefined) return null
  await syncKithCharacter(deps, who, a.gameId, campaignId, gateway(deps.kith, who.discordId))
  return null
}

/** `kith.link`: the Mediator links a Kith table they run, or unlinks it with a blank link. */
export async function linkKith(
  deps: KithDeps,
  who: Caller,
  a: { gameId: string; link: string | null },
  now = Date.now()
): Promise<KithSide> {
  const seat = await member(deps.db, a.gameId, who)
  if (!mayBindChannel(seat)) throw new RoomRefusal(KITH_REFUSALS.notMediator)
  const link = (a.link ?? '').trim()
  if (link === '') {
    // Linked or not yet (Kith links it once its Mediator signs in there), it stays off.
    await deps.db.batch([
      deps.db.prepare('delete from kith_links where game_id = ?1').bind(a.gameId),
      // Kith never links it again on its own (`KithSite.adopt`, `setUpNewGame`).
      deps.db
        .prepare(
          `insert into kith_unlinked (game_id, unlinked_at) values (?1, ?2)
           on conflict (game_id) do update set unlinked_at = excluded.unlinked_at`
        )
        .bind(a.gameId, now),
    ])
    return { campaignId: null, table: null, off: true }
  }
  const campaignId = kithCampaignId(link)
  if (campaignId === undefined) throw new RoomRefusal(KITH_REFUSALS.notALink)
  if (deps.kith === undefined) throw new RoomRefusal(KITH_REFUSALS.unreachable)
  const table = await tableOf(gateway(deps.kith, who.discordId), campaignId)
  if (table === null) throw new RoomRefusal(KITH_REFUSALS.notFound)
  if (!table.runs) throw new RoomRefusal(KITH_REFUSALS.notYours)
  // Linking the table it already has again changes nothing, so an unbind since holds.
  if ((await kithLinkOf(deps.db, a.gameId)) === table.campaignId)
    return { campaignId: table.campaignId, table }
  await deps.db
    .prepare(
      `insert into kith_links (game_id, kith_campaign_id, linked_at) values (?1, ?2, ?3)
       on conflict (game_id) do update set kith_campaign_id = excluded.kith_campaign_id,
         linked_at = excluded.linked_at`
    )
    .bind(a.gameId, table.campaignId, now)
    .run()
  await deps.db.prepare('delete from kith_unlinked where game_id = ?1').bind(a.gameId).run()
  await bindKithChannel(deps, who, a.gameId, table)
  return { campaignId: table.campaignId, table }
}

/** `kith.answer`: in, maybe or out for the Kith table's next session; the table again. */
export async function answerKith(
  deps: KithDeps,
  who: Caller,
  a: { gameId: string; sessionId: string; intent: KithIntent }
): Promise<KithSide> {
  await member(deps.db, a.gameId, who)
  const campaignId = await kithLinkOf(deps.db, a.gameId)
  if (campaignId === null) throw new RoomRefusal(KITH_REFUSALS.notLinked)
  if (deps.kith === undefined) throw new RoomRefusal(KITH_REFUSALS.unreachable)
  const client = gateway(deps.kith, who.discordId)
  const table = await tableOf(client, campaignId)
  if (table === null) throw new RoomRefusal(KITH_REFUSALS.unreachable)
  if (table.next === null || table.next.sessionId !== a.sessionId)
    throw new RoomRefusal(KITH_REFUSALS.notNext)
  try {
    await client.rsvp(a.sessionId, { intent: a.intent })
  } catch (error) {
    if (error instanceof KithError && error.status < 500) throw new RoomRefusal(error.message)
    throw new RoomRefusal(KITH_REFUSALS.unreachable)
  }
  // Kith has the answer; if it can't be read back, say the table as it was, answered.
  const after = await tableOf(client, campaignId)
  return { campaignId, table: after ?? { ...table, next: { ...table.next, myIntent: a.intent } } }
}

/**
 * The Mediator removed someone here (`removed`), or they came back by the
 * Game's own link: Kith seats nobody the Mediator took off (`KithSite.seat`).
 * Best effort, after the act it follows: a miss never undoes the removal or the join.
 */
export async function noteKithRemoval(
  db: SharedDb,
  gameId: string,
  discordId: string,
  removed: boolean
): Promise<void> {
  const write = removed
    ? db
        .prepare(
          `insert into kith_seat_removals (game_id, discord_id, removed_at) values (?1, ?2, ?3)
           on conflict (game_id, discord_id) do update set removed_at = excluded.removed_at`
        )
        .bind(gameId, discordId, Date.now())
    : db
        .prepare('delete from kith_seat_removals where game_id = ?1 and discord_id = ?2')
        .bind(gameId, discordId)
  try {
    await write.run()
  } catch (error) {
    console.warn(`[kith] seat removal for ${gameId} not ${removed ? 'noted' : 'cleared'}`, error)
  }
}

/**
 * A Game made here gets its Kith.town side on its own (Jrvs, Dec 16): Kith
 * makes a table for it in its Mediator's own circle and links it back here
 * (Kith asks `KithSite.adopt`) at once if they use Kith.town, or the first
 * time they sign in there. Asked after the Game is saved, after the answer
 * (`CallDeps.defer`), so New Game never waits on Kith.
 */
async function setUpOnKith(
  deps: Pick<KithDeps, 'kith'>,
  who: Caller,
  a: { gameId: string; name: string }
): Promise<string | null> {
  if (deps.kith === undefined) return null
  const client = gateway(deps.kith, who.discordId)
  const ask = () => client.siteCampaign({ siteCampaignId: a.gameId, name: a.name })
  // Kith keeps one table per Game, so a second try after a stumble is safe.
  for (const wait of [0, SETUP_RETRY_MS]) {
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait))
    try {
      return (await ask()).campaignId
    } catch (error) {
      // Refused (another GM's table, a bad name): asking again changes nothing.
      if (error instanceof KithError && error.status < 500) return null
    }
  }
  return null
}

/**
 * A Game saved here (`games.create`, `templates.createGame`): its Kith.town
 * side, under the name the room saved (it may tidy what was typed). Kith
 * keeps one table per Game, so asking again is safe. Skipped for a Game Kith
 * itself asked for (`kith_provisions`), one linked or adopted already, and
 * one its Mediator took off Kith (`kith_unlinked`). Never throws: a Game never fails
 * for Kith.
 */
async function setUpNewGame(
  deps: Pick<KithDeps, 'kith' | 'db'>,
  who: Caller,
  gameId: string,
  typed: string
): Promise<void> {
  if (deps.kith === undefined) return
  try {
    const settled = await deps.db
      .prepare(
        `select exists (select 1 from kith_provisions where game_id = ?1)
             or exists (select 1 from kith_links where game_id = ?1)
             or exists (select 1 from kith_adoptions where game_id = ?1)
             or exists (select 1 from kith_unlinked where game_id = ?1) as settled`
      )
      .bind(gameId)
      .first<{ settled: number }>()
    if (settled?.settled === 1) return
    const name = await gameName(deps.db, gameId).catch(() => typed)
    await setUpOnKith(deps, who, { gameId, name })
  } catch (error) {
    console.warn('[kith] a Game’s Kith.town side was not set up', error)
  }
}

/** `setUpNewGame`, finished after the answer when the Worker can (`later`). */
export function setUpLater(
  deps: Pick<KithDeps, 'kith' | 'db' | 'defer'>,
  who: Caller,
  gameId: string,
  typed: string
): void | Promise<void> {
  return later(deps, setUpNewGame(deps, who, gameId, typed))
}
