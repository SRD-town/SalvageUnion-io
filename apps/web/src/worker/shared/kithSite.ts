/**
 * Kith's door into salvageunion.io (ADR-070, [kith.md §6](../../../../../docs/architecture/kith.md)):
 * a Mediator who makes a table on Kith and picks Salvage Union may have it made
 * here too. Kith calls `KithSite.provision` (`../kithSite.ts`, a service
 * binding) with who they are on Discord and the Kith table, and gets back the
 * Game's address.
 *
 * Provisioning makes, for them:
 *
 *   - their account, found by Discord id, or made as their first sign-in makes it;
 *   - a Game named for the Kith table, theirs as its Mediator, made
 *     as "New Game" makes one (`games.create`);
 *   - its link to the Kith table (`kith_links`), so the Game's Kith section
 *     shows the table at once.
 *
 * Asking twice for one Kith table answers the same Game, and two calls at once
 * make one. A Game they linked to it themselves, as its Mediator,
 * is answered as it is. A Mediator can still make a Game here alone: nothing here runs
 * unless Kith asks.
 */
import {
  accountById,
  accountForPerson,
  accountIdOfPerson,
  personOfAccount,
} from 'kithtown/worker/auth'
import type { Sql } from 'kithtown/worker/d1'
import type { AdoptInput, ProvisionInput } from 'kithtown/worker/kith'
import {
  adoptInput,
  KITH_CAMPAIGN_ID,
  kithNames,
  ProvisionRefusal,
  provisionInput,
} from 'kithtown/worker/kith'
import { HAND_OFF } from '../auth'
import type { SharedDb } from './db'
import type { CallDeps } from './gameCalls'
import { gameCall } from './gameCalls'
import { bindLinkedChannel } from './kith'
import { gameFor, keepSeatAnswer } from './kithSeats'

/** A Game its Mediator took off Kith.town (`kith_unlinked`): Kith hears this. */
const TAKEN_OFF = 'Its Mediator took that Game off Kith.town'

const SITE_ORIGIN = 'https://salvageunion.io'

export type { AdoptInput, ProvisionInput }
export { ProvisionRefusal }

/** The Game made (or found) here for a Kith table. */
export type Provisioned = { gameId: string; url: string }

/**
 * Kith is trusted for the table: it asks only for a table its caller just made
 * there and runs, so the table is not read back from Kith here (as `linkKith`
 * reads it for a link made by hand on this site).
 */
/** As long as a Game's name may be. */
const MAX_NAME = 80

export type KithSiteDeps = Omit<CallDeps, 'newId'> & {
  /** The shared database as sign-in reads it. */
  sql: Sql
  newId: () => string
}

const gameUrl = (gameId: string) => `${SITE_ORIGIN}/campaigns/${gameId}`

/** The kit's input check, its one refusal that names Kith said as this site names it. */
function inOurWords<T>(check: () => T): T {
  try {
    return check()
  } catch (error) {
    if (error instanceof ProvisionRefusal && error.message === 'Not a Kith table')
      throw new ProvisionRefusal('Not a Kith.town table')
    throw error
  }
}

/** Who somebody is, as Kith last saw them: by every name Kith gives them. */
type Someone = Pick<ProvisionInput, 'discordId' | 'aliases' | 'name' | 'avatarUrl'>

/**
 * Their account and the rooms' name for it: the one any of Kith's names for
 * them signs in to (by Discord id, or tied to their Kith account), made now as
 * their first sign-in makes it if need be (`accountForPerson`).
 */
async function accountOf(
  sql: Sql,
  input: Someone,
  now: number
): Promise<{ accountId: string; person: string }> {
  const names = await fromKith(sql, [input.discordId, ...input.aliases])
  if (names.length === 0) throw new ProvisionRefusal('Not a Kith.town account')
  return accountForPerson(
    sql,
    names,
    { name: input.name.trim() || null, avatarUrl: input.avatarUrl },
    now,
    HAND_OFF
  )
}

/**
 * Kith's names for somebody, less any `account:<id>` that is this site's own
 * account `<id>` (one with neither Discord nor a tie to Kith): an `account:`
 * name from Kith is Kith's account id, never one of this site's.
 */
async function fromKith(sql: Sql, names: readonly string[]): Promise<string[]> {
  const kept: string[] = []
  for (const name of names) {
    if (name.startsWith('account:')) {
      const own = await sql.first<{ own: number }>(
        'select 1 as own from accounts where account_id = ? and discord_id is null and central_id is null',
        name.slice('account:'.length)
      )
      if (own !== null) continue
    }
    kept.push(name)
  }
  return kept
}

/** The rooms' name here for somebody Kith names by `names`, or null when nobody here signs in as them. */
export async function personHere(sql: Sql, names: readonly string[]): Promise<string | null> {
  const kith = await fromKith(sql, names)
  if (kith.length === 0) return null
  const accountId = await accountIdOfPerson(sql, kith, HAND_OFF)
  const account = accountId === null ? null : await accountById(sql, accountId)
  return account === null ? null : personOfAccount(account, HAND_OFF.trusts)
}

/** A Game they mediate that they linked to the Kith table themselves, first linked. */
async function handLinked(
  db: SharedDb,
  discordId: string,
  kithCampaignId: string
): Promise<string | null> {
  const row = await db
    .prepare(
      `select k.game_id from kith_links k join memberships m on m.game_id = k.game_id
       where k.kith_campaign_id = ?1 and m.discord_id = ?2 and m.mediator = 1
       order by k.linked_at, k.game_id limit 1`
    )
    .bind(kithCampaignId, discordId)
    .first<{ game_id: string }>()
  return row?.game_id ?? null
}

/** The Game id chosen for them and the Kith table, choosing `fresh` unless one was chosen first. */
async function claimed(
  db: SharedDb,
  input: ProvisionInput,
  fresh: string,
  now: number
): Promise<string> {
  await db
    .prepare(
      `insert into kith_provisions (discord_id, kith_campaign_id, game_id, made_at)
       values (?1, ?2, ?3, ?4) on conflict (discord_id, kith_campaign_id) do nothing`
    )
    .bind(input.discordId, input.kithCampaignId, fresh, now)
    .run()
  const row = await db
    .prepare('select game_id from kith_provisions where discord_id = ?1 and kith_campaign_id = ?2')
    .bind(input.discordId, input.kithCampaignId)
    .first<{ game_id: string }>()
  if (row === null) throw new ProvisionRefusal('The Game could not be made')
  return row.game_id
}

/**
 * Make the Mediator's account, Game and its Kith link here for a Kith table,
 * or find them. The Game's id is chosen once (`kith_provisions`) and making a
 * Game is a no-op for an id already made, so a call that failed partway, asked
 * again, finishes that same Game, and two calls at once make one.
 */
export async function provision(
  raw: unknown,
  deps: KithSiteDeps,
  now: number = Date.now()
): Promise<Provisioned> {
  const asked = inOurWords(() => provisionInput(raw, { game: 'Game', withoutDiscord: true }))
  const { accountId, person } = await accountOf(deps.sql, asked, now)
  // Named from here on as the rooms here name them.
  const input = { ...asked, discordId: person }
  /** Whether the chosen Game is made and theirs already: then it is not made again. */
  let theirs = false
  let chosen = await deps.db
    .prepare(
      'select game_id, linked_at from kith_provisions where discord_id = ?1 and kith_campaign_id = ?2'
    )
    .bind(input.discordId, input.kithCampaignId)
    .first<{ game_id: string; linked_at: number | null }>()
  if (chosen !== null) {
    const state = await deps.db
      .prepare(
        `select exists (select 1 from games where game_id = ?1) as made,
           exists (select 1 from memberships where game_id = ?1 and discord_id = ?2) as member,
           exists (select 1 from kith_unlinked where game_id = ?1) as off`
      )
      .bind(chosen.game_id, input.discordId)
      .first<{ made: number; member: number; off: number }>()
    // Theirs but taken off Kith.town since: Kith hears so, as `adopt` tells it.
    if (state?.made && state.member && state.off) throw new ProvisionRefusal(TAKEN_OFF)
    // Made, linked and theirs: answered as it stands now, whatever they have done with it since.
    if (state?.made && state.member && chosen.linked_at !== null)
      return { gameId: chosen.game_id, url: gameUrl(chosen.game_id) }
    // Made, but they left it: that one is not theirs any more, and a new one is made. The one
    // they left stays linked to the Kith table for those still in it: that link is theirs now.
    if (state?.made && !state.member) {
      // That row only: a call at the same moment may have chosen a new one already.
      await deps.db
        .prepare(
          'delete from kith_provisions where discord_id = ?1 and kith_campaign_id = ?2 and game_id = ?3'
        )
        .bind(input.discordId, input.kithCampaignId, chosen.game_id)
        .run()
      chosen = null
    }
    // Not made or not linked yet (a call that failed partway, or one at work now): finished below.
    // Made and theirs already: never made again, since its Mediator appointment would undo
    // a handover since. (Should a first call have stopped between making the Game and
    // appointing them, they are its Mediator anyway: its creator is.)
    theirs = Boolean(state?.made && state.member)
  }
  if (!theirs) {
    // A Game they linked to the table themselves since stands in for one not made yet.
    const own = await handLinked(deps.db, input.discordId, input.kithCampaignId)
    if (own !== null && own !== chosen?.game_id) {
      if (chosen !== null) {
        // A first call may have made that Game in its room and stopped before it was
        // published: published now, it shows in their list like any Game they made.
        await deps
          .game(chosen.game_id)
          .republish()
          .catch(() => undefined)
        await deps.db
          .prepare(
            'delete from kith_provisions where discord_id = ?1 and kith_campaign_id = ?2 and game_id = ?3'
          )
          .bind(input.discordId, input.kithCampaignId, chosen.game_id)
          .run()
      }
      return { gameId: own, url: gameUrl(own) }
    }
  }
  const gameId = chosen?.game_id ?? (await claimed(deps.db, input, deps.newId(), now))

  const who = { discordId: input.discordId, accountId }
  const name = input.campaignName.trim().slice(0, MAX_NAME)
  if (!theirs) {
    const made = await gameCall('games.create', { name }, who, {
      ...deps,
      newId: () => gameId,
    })
    if (made === null || !made.ok)
      throw new ProvisionRefusal(made?.ok === false ? made.refusal : 'The Game could not be made')
  }
  // The link, unless the Game was linked since to another table or its Mediator took
  // it off Kith (`kith_unlinked`): their own choice holds.
  const current = await deps.db
    .prepare(
      `select (select kith_campaign_id from kith_links where game_id = ?1) as kith_campaign_id,
              exists (select 1 from kith_unlinked where game_id = ?1) as off`
    )
    .bind(gameId)
    .first<{ kith_campaign_id: string | null; off: number }>()
  // Taken off: Kith hears so, as `adopt` tells it, rather than a Game it can't reach.
  if (current?.off === 1) throw new ProvisionRefusal(TAKEN_OFF)
  const linked = current?.kith_campaign_id ?? null
  if (linked === null || linked === input.kithCampaignId) {
    // An unlink landing between that read and this write still wins.
    await deps.db
      .prepare(
        `insert into kith_links (game_id, kith_campaign_id, linked_at)
         select ?1, ?2, ?3 where not exists (select 1 from kith_unlinked where game_id = ?1)
         on conflict (game_id) do nothing`
      )
      .bind(gameId, input.kithCampaignId, now)
      .run()
    const held = await deps.db
      .prepare('select kith_campaign_id from kith_links where game_id = ?1')
      .bind(gameId)
      .first<{ kith_campaign_id: string }>()
    const kithDeps = { db: deps.db, game: deps.game as never, kith: deps.kith, bot: deps.bot }
    if (held?.kith_campaign_id === input.kithCampaignId)
      await bindLinkedChannel(kithDeps, who, gameId, input.kithCampaignId)
  }
  await deps.db
    .prepare('update kith_provisions set linked_at = ?3 where discord_id = ?1 and game_id = ?2')
    .bind(input.discordId, gameId, now)
    .run()
  return { gameId, url: gameUrl(gameId) }
}

/**
 * Whether `?2` runs Game `?1` for Kith: its Mediator, the Game's GM, who is
 * who Kith made the table for. (A Game whose Organiser stood in for a missing
 * Mediator made that Organiser its Mediator when the role was retired:
 * migrations/0016_one_gm.sql.)
 */
const RUNS = `exists (select 1 from memberships m where m.game_id = ?1 and m.discord_id = ?2
  and m.mediator = 1)`

type Adoption = { game_id: string; kith_campaign_id: string; bound: number }

/**
 * Link a Game made here alone to the Kith table Kith made for it from this
 * site's own record (Kith's back-port: [kith.md §7](../../../../../docs/architecture/kith.md)).
 * Kith asks once its Mediator first signs in to Kith, so nothing shows here
 * before they have. Only for a Game they run (`RUNS`), and never over a link
 * already made: a Game linked to another table keeps it, and Kith is told why.
 * Done once (`kith_adoptions`, one per Game and per table): asked again, it
 * answers as it stands, so an unlink or unbind since holds. A Game its
 * Mediator took off Kith.town (`kith_unlinked`) is refused, which Kith keeps
 * as the row's settled answer and does not ask again.
 */
export async function adopt(
  raw: unknown,
  deps: KithSiteDeps,
  now: number = Date.now()
): Promise<Provisioned> {
  const asked = inOurWords(() => adoptInput(raw, { game: 'Game', withoutDiscord: true }))
  const { gameId, kithCampaignId } = asked
  const adoption = () =>
    deps.db
      .prepare(
        'select game_id, kith_campaign_id, bound from kith_adoptions where game_id = ?1 or kith_campaign_id = ?2'
      )
      .bind(gameId, kithCampaignId)
      .all<Adoption>()
      .then((rows) => rows.results)
  /** The adoption standing for this Game and table, or why it can't be. */
  const standing = (rows: Adoption[]) => {
    if (rows.some((r) => r.game_id !== gameId))
      throw new ProvisionRefusal('That Kith.town table is another Game’s')
    if (rows.some((r) => r.kith_campaign_id !== kithCampaignId))
      throw new ProvisionRefusal('That Game was linked to another Kith.town table')
    return rows.length > 0
  }
  // Taken off Kith.town by its Mediator: it stays off.
  const off = await deps.db
    .prepare('select 1 as off from kith_unlinked where game_id = ?1')
    .bind(gameId)
    .first<{ off: number }>()
  if (off !== null) throw new ProvisionRefusal(TAKEN_OFF)
  // Who runs the Game, as the rooms here name them (Kith's name for them may differ:
  // a Discord attached on Kith since). Nobody here signs in as them: they run nothing.
  const kith = await fromKith(deps.sql, [asked.discordId, ...asked.aliases])
  if (kith.length === 0) throw new ProvisionRefusal('Not a Kith.town account')
  const discordId = (await personHere(deps.sql, kith)) ?? (kith[0] as string)
  const before = await adoption()
  const done = () =>
    deps.db.prepare('update kith_adoptions set bound = 1 where game_id = ?1').bind(gameId).run()
  if (standing(before)) {
    // Done, channel and all: answered as it stands, so an unlink or unbind since holds.
    if (before.every((r) => r.bound === 1)) return { gameId, url: gameUrl(gameId) }
  } else {
    const linked = await deps.db
      .prepare('select kith_campaign_id from kith_links where game_id = ?1')
      .bind(gameId)
      .first<{ kith_campaign_id: string }>()
    if (linked !== null && linked.kith_campaign_id !== kithCampaignId)
      throw new ProvisionRefusal('That Game is linked to another Kith.town table')
    // Claimed and linked in one batch, both only while they run it and it has no other
    // link: a Game ending at the same moment (its rows gone in one batch too) leaves neither.
    await deps.db.batch([
      deps.db
        .prepare(
          `insert into kith_adoptions (game_id, kith_campaign_id, discord_id, adopted_at, bound)
           select ?1, ?3, ?2, ?4, ?5 where ${RUNS}
             and not exists (select 1 from kith_links where game_id = ?1 and kith_campaign_id != ?3)
             and not exists (select 1 from kith_unlinked where game_id = ?1)
           on conflict do nothing`
        )
        // A link they made by hand to this table bound its own channel already.
        .bind(gameId, discordId, kithCampaignId, now, linked === null ? 0 : 1),
      deps.db
        .prepare(
          `insert into kith_links (game_id, kith_campaign_id, linked_at)
           select ?1, ?3, ?4 where ${RUNS}
             and exists (select 1 from kith_adoptions where game_id = ?1 and kith_campaign_id = ?3)
             and not exists (select 1 from kith_unlinked where game_id = ?1)
           on conflict (game_id) do nothing`
        )
        .bind(gameId, discordId, kithCampaignId, now),
    ])
    const claimed = await adoption()
    if (!standing(claimed)) throw new ProvisionRefusal('They no longer run that Game')
    if (claimed.every((r) => r.bound === 1)) return { gameId, url: gameUrl(gameId) }
  }
  // Linked here (now, or by a call cut off before its channel): bound into a gap, by a
  // Mediator, as a link by hand binds it, unless they unlinked it since.
  const state = await deps.db
    .prepare(
      `select (select kith_campaign_id from kith_links where game_id = ?1) as link,
         exists (select 1 from memberships where game_id = ?1 and discord_id = ?2 and mediator = 1) as mediator`
    )
    .bind(gameId, discordId)
    .first<{ link: string | null; mediator: number }>()
  if (state?.link === kithCampaignId && state.mediator) {
    const kithDeps = { db: deps.db, game: deps.game as never, kith: deps.kith, bot: deps.bot }
    await bindLinkedChannel(kithDeps, { discordId }, gameId, kithCampaignId)
  }
  await done()
  return { gameId, url: gameUrl(gameId) }
}

/** A player who took a seat at a Kith table (kith-town `apps/kith/src/sites.ts`, `SeatInput`): by every name Kith gives them. */
export type SeatInput = Omit<ProvisionInput, 'campaignName' | 'aliases'> & {
  /** Their other names here, after Kith's own (`kithNames`): none from a Kith that sends none. */
  aliases?: string[]
  /** The Game's Mediator, as `seated` named them and Kith checked they run the Kith table. */
  gm: string
}

/**
 * Seat a player who joined the Kith table on the Game here linked to it, as
 * its own invite link seats them (`invites.redeem`): their account found by
 * Discord id, or made as their first sign-in makes it (made even when the Game
 * then refuses, as a first sign-in makes one). A Game with no invite link yet,
 * or one reset as they join, gets the one its Mediator would get on asking. Seating a member
 * changes nothing. Refused when nothing here is linked to the table, when
 * more than one Game is and Kith made none of them for its Mediator now (which is the table's is unknown here, and a player
 * seated in the wrong one would see another Mediator's Game), or as the Game
 * refuses its own invite (ending, say), or when its Mediator is not the `gm`
 * Kith checked runs the table (Kith asks `seated` first).
 * A player the Mediator removed here is refused (`kith_seat_removals`) until
 * the Game's own invite brings them back.
 */
export async function seat(
  raw: SeatInput,
  deps: KithSiteDeps,
  now: number = Date.now()
): Promise<Provisioned> {
  const names = await fromKith(deps.sql, kithNames(raw))
  const { kithCampaignId } = raw ?? {}
  if (names.length === 0) throw new ProvisionRefusal('Not a Kith.town account')
  if (typeof kithCampaignId !== 'string' || !KITH_CAMPAIGN_ID.test(kithCampaignId))
    throw new ProvisionRefusal('Not a Kith table')
  const game = await gameFor(deps.db, kithCampaignId)
  if (game === null) throw new ProvisionRefusal('No Game here is linked to that Kith table')
  if (game === 'ambiguous')
    throw new ProvisionRefusal('More than one Game here is linked to that Kith table')
  // Only the Game whose Mediator Kith checked: one handed on since, or a stale link, takes nobody.
  if (typeof raw.gm !== 'string' || game.mediator !== raw.gm)
    throw new ProvisionRefusal('That Game’s Mediator is not the one Kith checked')
  const answer = { gameId: game.gameId, url: gameUrl(game.gameId) }
  // As the rooms here name them: their account's name, or, before they have one, the
  // name it is made under (Kith's first: `accountForPerson`).
  const discordId = (await personHere(deps.sql, names)) ?? (names[0] as string)
  const member = await deps.db
    .prepare('select 1 from memberships where game_id = ?1 and discord_id = ?2')
    .bind(game.gameId, discordId)
    .first()
  // Kith seated them there: opening the Game never asks it again for this table (`seatAt`).
  // Best effort: the seat here stands whether or not its answer is kept.
  const seatedThere = () =>
    keepSeatAnswer(deps.db, game.gameId, discordId, kithCampaignId, now).catch((error) =>
      console.warn(`[kith] seat answer for ${game.gameId} not kept`, error)
    )
  if (member !== null) {
    await seatedThere()
    return answer
  }
  // A removal the Mediator made here holds: only the Game's own invite brings them back.
  const removed = await deps.db
    .prepare('select 1 from kith_seat_removals where game_id = ?1 and discord_id = ?2')
    .bind(game.gameId, discordId)
    .first()
  if (removed !== null) throw new ProvisionRefusal('The Mediator removed them from that Game here')
  const input = inOurWords(() =>
    provisionInput(
      { ...raw, discordId, aliases: names, kithCampaignId, campaignName: '-' },
      { game: 'Game', withoutDiscord: true }
    )
  )
  const { accountId, person } = await accountOf(deps.sql, input, now)
  // Their account came to be under another name since the checks above (a first
  // sign-in just now): seated under it unchecked would split them, so not now.
  if (person !== discordId) throw new ProvisionRefusal('They signed in here just now: ask again')
  /** The Game's invite as its Mediator would get it now, minted if it has none. */
  const minted = async (): Promise<string> => {
    if (game.mediator === null) throw new ProvisionRefusal('That Game has no Mediator')
    const mediator = {
      discordId: game.mediator,
      // Minting reads only who they are on Discord; the account, when there is one.
      accountId: (await accountIdOfPerson(deps.sql, game.mediator, HAND_OFF)) ?? '',
    }
    const link = await gameCall('invites.link', { gameId: game.gameId }, mediator, deps)
    if (link === null || !link.ok)
      throw new ProvisionRefusal(link?.ok === false ? link.refusal : 'No invite link')
    return String(link.value)
  }
  const redeem = (code: string) =>
    gameCall('invites.redeem', { code }, { discordId, accountId }, { ...deps, fromKith: true })
  const shared = await deps.db
    .prepare('select code from invites where game_id = ?1')
    .bind(game.gameId)
    .first<{ code: string }>()
  let joined = await redeem(shared?.code ?? (await minted()))
  // The shared copy can trail a reset: once more, with the code the room has now.
  if (shared !== null && joined !== null && !joined.ok) joined = await redeem(await minted())
  if (joined === null || !joined.ok)
    throw new ProvisionRefusal(
      joined?.ok === false ? joined.refusal : 'The seat could not be taken'
    )
  await seatedThere()
  return answer
}

/**
 * Whether `discordId` plays (not mediates) in the Game here linked to the Kith
 * table, and its Mediator on Discord: how Kith checks this site's word before
 * it seats somebody there because they joined here.
 */
export async function seated(
  db: SharedDb,
  sql: Sql,
  raw: { discordId: string; aliases?: string[]; kithCampaignId: string }
): Promise<{ seated: boolean; gm: string | null }> {
  const names = kithNames(raw)
  const { kithCampaignId } = raw ?? {}
  if (
    names.length === 0 ||
    typeof kithCampaignId !== 'string' ||
    !KITH_CAMPAIGN_ID.test(kithCampaignId)
  )
    return { seated: false, gm: null }
  const game = await gameFor(db, kithCampaignId)
  if (game === null || game === 'ambiguous') return { seated: false, gm: null }
  // As the rooms here name them; nobody here signs in as them, and they sit nowhere.
  const discordId = await personHere(sql, names)
  if (discordId === null) return { seated: false, gm: game.mediator }
  const row = await db
    .prepare('select 1 from memberships where game_id = ?1 and discord_id = ?2 and mediator = 0')
    .bind(game.gameId, discordId)
    .first()
  return { seated: row !== null, gm: game.mediator }
}
