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
import { KithError } from 'kithtown/client'
import { isDiscordId } from 'kithtown/worker/auth'
import type { KithIntent } from 'kithtown/worker/kith'
import {
  answerKithSession,
  KithRefusal,
  kithTableOf,
  linkKithTable,
  siteGateway,
  syncKithSeat,
} from 'kithtown/worker/kith'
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

export type { KithIntent }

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
  waitUntil?: ((work: Promise<unknown>) => void) | undefined
}

type Caller = { discordId: string }

/** Kith's gateway as these calls ask it, as `viewer`: a call that outlasts the kit's timeout fails. */
const gateway = (kith: KithBinding, viewer: string): KithClient => siteGateway(kith, viewer)

/** A Game its Mediator took off Kith.town stays off it. */
const TAKEN_OFF = 'Its Mediator took this Game off Kith.town for good.'

/** How long a new Game's Kith.town setup waits before its one retry. */
const SETUP_RETRY_MS = 3_000
/** Kith's answers that are worth that retry although under 500: too many, too slow. */
const BUSY = new Set([408, 429])

/** A kit refusal in this site's words, as the player reads it. */
function refusalOf(error: unknown): never {
  if (!(error instanceof KithRefusal)) throw error
  if (error.code === 'kith') throw new RoomRefusal(error.message)
  throw new RoomRefusal(KITH_REFUSALS[error.code])
}

/** The Kith campaign a Game is linked to, or null. */
async function kithLinkOf(db: SharedDb, gameId: string): Promise<string | null> {
  const row = await db
    .prepare('select kith_campaign_id from kith_links where game_id = ?1')
    .bind(gameId)
    .first<{ kith_campaign_id: string }>()
  return row?.kith_campaign_id ?? null
}

const tableOf = kithTableOf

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
    name: pilot.name,
    sheetUrl: shared === null ? null : `${SITE_ORIGIN}${publicPath('pilot', pilot.id, pilot.name)}`,
  }
}

/**
 * Put the viewer's pilot on their player's seat at the Kith table (Jrvs: "name
 * auto, sheet link if shared"), as the kit's `syncKithSeat` does: what Kith
 * holds is the record, a description written there is kept, and nothing goes
 * on a GM's seat. Best effort: Kith refusing or away changes nothing here.
 */
async function syncKithCharacter(
  deps: KithDeps,
  who: Caller,
  gameId: string,
  campaignId: string
): Promise<void> {
  try {
    const pilot = await pilotOf(deps, who, gameId)
    if (pilot === null) return
    await syncKithSeat(deps.kith, who.discordId, campaignId, pilot)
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
    const table = await tableOf(gateway(deps.kith, who.discordId), campaignId)
    // Still linked to it once Kith answered: an unlink meanwhile binds nothing.
    if ((await kithLinkOf(deps.db, gameId)) !== campaignId) return
    await bindKithChannel(deps, who, gameId, table)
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
  const seat = await member(deps.db, a.gameId, who)
  const campaignId = await kithLinkOf(deps.db, a.gameId)
  if (campaignId === null) {
    const off = await deps.db
      .prepare('select 1 as off from kith_unlinked where game_id = ?1')
      .bind(a.gameId)
      .first<{ off: number }>()
    return off === null ? { campaignId, table: null } : { campaignId, table: null, off: true }
  }
  if (deps.kith === undefined) return { campaignId, table: null }
  const kith = notingHidden(deps.kith)
  const client = gateway(kith.binding, who.discordId)
  const table = await tableOf(client, campaignId)
  // Only a player Kith.town answered "no such table" (not one it never answered).
  if (table !== null || mayBindChannel(seat) || !kith.hidden()) return { campaignId, table }
  // A player seated here whom Kith.town won't show the table to yet (they joined
  // before a seat here was a seat there, or that seat missed): seated there now,
  // so the section shows for every player as for the Mediator, then read again.
  // Kith seats nobody its GM took off the table.
  if (!(await seatAt(deps.db, deps.kith, a.gameId, who.discordId))) return { campaignId, table }
  return { campaignId, table: await tableOf(client, campaignId) }
}

/**
 * `kith`, noting whether Kith answered a 404 (a table it won't show this
 * viewer), which `kithTableOf` answers as null just as it does Kith away.
 */
function notingHidden(kith: KithBinding): { binding: KithBinding; hidden: () => boolean } {
  let hidden = false
  return {
    binding: {
      fetch: async (request) => {
        const response = await kith.fetch(request)
        if (response.status === 404) hidden = true
        return response
      },
    },
    hidden: () => hidden,
  }
}

/** Run `work` after the answer where the Worker can, else now. Never throws. */
function later(deps: Pick<KithDeps, 'waitUntil'>, work: Promise<unknown>): void | Promise<void> {
  const settled = work.then(
    () => undefined,
    () => undefined
  )
  if (deps.waitUntil) deps.waitUntil(settled)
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
  await syncKithCharacter(deps, who, a.gameId, campaignId)
  return null
}

/** `kith.link`: the Mediator links a Kith table they run, or unlinks it with a blank link. */
export async function linkKith(
  deps: KithDeps,
  who: Caller,
  a: { gameId: string; link: string | null; off?: true | undefined },
  now = Date.now()
): Promise<KithSide> {
  const seat = await member(deps.db, a.gameId, who)
  if (!mayBindChannel(seat)) throw new RoomRefusal(KITH_REFUSALS.notMediator)
  const link = (a.link ?? '').trim()
  // A blank link alone (an older page's Unlink) only unlinks; `off` takes it off for good.
  if (link === '' && a.off !== true) {
    await deps.db.prepare('delete from kith_links where game_id = ?1').bind(a.gameId).run()
    return { campaignId: null, table: null }
  }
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
  const off = await deps.db
    .prepare('select 1 as off from kith_unlinked where game_id = ?1')
    .bind(a.gameId)
    .first()
  // Taken off for good (the dialog says so): no call puts it back.
  if (off !== null) throw new RoomRefusal(TAKEN_OFF)
  const table = await linkKithTable(deps.kith, who.discordId, link).catch(refusalOf)
  // Linking the table it already has again changes nothing, so an unbind since holds.
  if ((await kithLinkOf(deps.db, a.gameId)) === table.campaignId)
    return { campaignId: table.campaignId, table }
  // An unlink landing while Kith answered still wins.
  await deps.db
    .prepare(
      `insert into kith_links (game_id, kith_campaign_id, linked_at)
       select ?1, ?2, ?3 where not exists (select 1 from kith_unlinked where game_id = ?1)
       on conflict (game_id) do update set kith_campaign_id = excluded.kith_campaign_id,
         linked_at = excluded.linked_at`
    )
    .bind(a.gameId, table.campaignId, now)
    .run()
  if ((await kithLinkOf(deps.db, a.gameId)) !== table.campaignId) throw new RoomRefusal(TAKEN_OFF)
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
  const table = await answerKithSession(
    deps.kith,
    who.discordId,
    campaignId,
    a.sessionId,
    a.intent
  ).catch(refusalOf)
  return { campaignId, table }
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
 * The Game linked to a Kith table, and its Mediator's Discord id. More than one Game here
 * may link one table (a link is per Game): then which is the table's is
 * unknown, and `'ambiguous'` says so.
 */
export async function gameFor(
  db: SharedDb,
  kithCampaignId: string
): Promise<{ gameId: string; mediator: string | null } | null | 'ambiguous'> {
  const { results } = await db
    .prepare(
      `select k.game_id, m.discord_id, (exists (select 1 from kith_provisions p
         where p.kith_campaign_id = ?1 and p.game_id = k.game_id
           and p.discord_id = m.discord_id)
         or exists (select 1 from kith_adoptions a
         where a.kith_campaign_id = ?1 and a.game_id = k.game_id
           and a.discord_id = m.discord_id)) as provisioned
       from kith_links k
       join games g on g.game_id = k.game_id
       left join memberships m on m.game_id = k.game_id and m.mediator = 1
       where k.kith_campaign_id = ?1 order by k.linked_at, k.game_id`
    )
    .bind(kithCampaignId)
    .all<{ game_id: string; discord_id: string | null; provisioned: number }>()
  const games = new Set(results.map((r) => r.game_id))
  // Several linked: the one Kith made (or adopted) here for the table now (a Game made again after its
  // Mediator left the first leaves that one linked for those still in it).
  const named = results.filter((r) => r.provisioned === 1)
  const pick =
    games.size === 1 ? results : new Set(named.map((r) => r.game_id)).size === 1 ? named : null
  const [first] = pick ?? []
  if (games.size === 0) return null
  if (first === undefined) return 'ambiguous'
  return { gameId: first.game_id, mediator: first.discord_id }
}

/**
 * A player who joined by the Game's own invite takes their seat at the linked
 * Kith table too (kith.md §8). Only from the Game Kith reads (`KithSite.seated`
 * answers for it), since Kith checks the seat there first. Best effort: Kith
 * away or refusing never undoes the join here.
 */
export async function seatOnKith(
  deps: {
    db: SharedDb
    kith?: KithBinding | undefined
    waitUntil?: (work: Promise<unknown>) => void
  },
  gameId: string,
  discordId: string
): Promise<void> {
  const { db, kith, waitUntil } = deps
  if (kith === undefined || !isDiscordId(discordId)) return
  // Kith calls back here (`KithSite.seated`) to check: after the answer, where the request allows.
  const seating = seatAt(db, kith, gameId, discordId)
  if (waitUntil) waitUntil(seating)
  else await seating
}

/** Seat `discordId` at the Game's Kith table; whether Kith seated them. Never throws. */
async function seatAt(
  db: SharedDb,
  kith: KithBinding,
  gameId: string,
  discordId: string
): Promise<boolean> {
  if (!isDiscordId(discordId)) return false
  try {
    const link = await db
      .prepare('select kith_campaign_id from kith_links where game_id = ?1')
      .bind(gameId)
      .first<{ kith_campaign_id: string }>()
    if (link === null) return false
    const game = await gameFor(db, link.kith_campaign_id)
    if (game === null || game === 'ambiguous' || game.gameId !== gameId) return false
    await siteGateway(kith, discordId).seat(link.kith_campaign_id)
    return true
  } catch (error) {
    console.warn(`[kith] seat at the Kith table for ${gameId} failed`, error)
    return false
  }
}

/**
 * A Game made here gets its Kith.town side on its own (Jrvs, Dec 16): Kith
 * makes a table for it in its Mediator's own circle and links it back here
 * (Kith asks `KithSite.adopt`) at once if they use Kith.town, or the first
 * time they sign in there. Asked after the Game is saved, after the answer
 * (`CallDeps.waitUntil`), so New Game never waits on Kith.
 */
async function setUpOnKith(
  deps: Pick<KithDeps, 'kith' | 'db'>,
  who: Caller,
  a: { gameId: string; name: string }
): Promise<string | null> {
  if (deps.kith === undefined) return null
  const client = gateway(deps.kith, who.discordId)
  const ask = () => client.siteCampaign({ siteCampaignId: a.gameId, name: a.name })
  // Kith keeps one table per Game, so a second try after a stumble is safe.
  for (const wait of [0, SETUP_RETRY_MS]) {
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait))
    // Ended or taken off Kith since it was made: nothing goes to Kith.
    const go = await deps.db
      .prepare(
        `select exists (select 1 from games where game_id = ?1)
            and not exists (select 1 from kith_unlinked where game_id = ?1) as go`
      )
      .bind(a.gameId)
      .first<{ go: number }>()
    if (go?.go !== 1) return null
    try {
      return (await ask()).campaignId
    } catch (error) {
      // Refused (another GM's table, a bad name): asking again changes nothing. Busy is not refused.
      if (error instanceof KithError && error.status < 500 && !BUSY.has(error.status)) return null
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
    const name = (await gameName(deps.db, gameId).catch(() => typed)).trim()
    // No name to give Kith: a later back-port run picks it up.
    if (name === '') return
    await setUpOnKith(deps, who, { gameId, name })
  } catch (error) {
    console.warn('[kith] a Game’s Kith.town side was not set up', error)
  }
}

/** The calls that make a Game here. */
const NEW_GAME = new Set(['games.create', 'templates.createGame'])

/**
 * After a Games call's answer (`serveGameCall`): a Game it made gets its Kith.town
 * side (`setUpNewGame`), finished after the answer where the Worker can (`later`).
 */
export function setUpAfter(
  on: { db: SharedDb; kith?: KithBinding | undefined; waitUntil?: KithDeps['waitUntil'] },
  who: Caller | null,
  call: { name: string; args: unknown; answer: { ok: boolean; value?: unknown } | null }
): void | Promise<void> {
  const { name, args, answer } = call
  const deps = { db: on.db, kith: on.kith, waitUntil: on.waitUntil }
  if (who === null || !NEW_GAME.has(name) || answer?.ok !== true) return
  if (typeof answer.value !== 'string') return
  const typed = (args as { name?: unknown } | null)?.name
  const work = setUpNewGame(deps, who, answer.value, typeof typed === 'string' ? typed : '')
  return later(deps, work)
}
