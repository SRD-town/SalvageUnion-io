/**
 * Seats at a Game's linked Kith table (ADR-070, kith.md §8): who the Mediator
 * took off it, which Game a Kith table is, and a player's seat there, asked at
 * their join or the first time they open the Game while Kith.town hides it.
 */

import type { KithBinding } from 'kithtown/client'
import { KithError } from 'kithtown/client'
import { isKithPerson, siteGateway } from 'kithtown/worker/kith'
import type { SharedDb } from './db'

/**
 * Kith's own no to a seat (`PUT /campaigns/{id}/seat`): ended, full or removed. A 404 is not
 * kept: Kith answers it too when it could not check the seat with this site. */
function refused(error: unknown): boolean {
  if (!(error instanceof KithError)) return false
  return error.status === 409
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
  if (kith === undefined || !isKithPerson(discordId)) return
  // Kith calls back here (`KithSite.seated`) to check: after the answer, where the request allows.
  const seating = seatAt(db, kith, gameId, discordId)
  if (waitUntil) waitUntil(seating)
  else await seating
}

/** Kith's answer to a seat at `kithCampaignId`, kept (`kith_seat_asks`): seated, or refused. */
export function keepSeatAnswer(
  db: SharedDb,
  gameId: string,
  discordId: string,
  kithCampaignId: string,
  now = Date.now()
) {
  return db
    .prepare(
      `insert into kith_seat_asks (game_id, discord_id, kith_campaign_id, answered_at)
       values (?1, ?2, ?3, ?4)
       on conflict (game_id, discord_id, kith_campaign_id) do update set answered_at = excluded.answered_at`
    )
    .bind(gameId, discordId, kithCampaignId, now)
    .run()
}

/**
 * Whether Kith names this person so: a Discord id, or `account:<id>` of an
 * account here tied to Kith's account `<id>`. Never this site's own account ids.
 */
async function kithKnows(db: SharedDb, person: string): Promise<boolean> {
  if (!person.startsWith('account:')) return true
  const tied = await db
    .prepare('select 1 as tied from accounts where central_id = ?1')
    .bind(`kith:${person.slice('account:'.length)}`)
    .first<{ tied: number }>()
  return tied !== null
}

/**
 * Seat `discordId` at the Game's Kith table; whether Kith seated them. Never
 * throws. Kith's answer, yes or a refusal, is kept (`kith_seat_asks`); with
 * `unasked`, only where none is kept for that table, so opening the Game never
 * puts back a player who left the table on Kith.town, nor asks again for one
 * Kith refused. Kith away, busy or misconfigured keeps nothing: asked again.
 */
export async function seatAt(
  db: SharedDb,
  kith: KithBinding,
  gameId: string,
  discordId: string,
  { unasked = false }: { unasked?: boolean } = {}
): Promise<boolean> {
  if (!isKithPerson(discordId)) return false
  try {
    if (!(await kithKnows(db, discordId))) return false
    const link = await db
      .prepare('select kith_campaign_id from kith_links where game_id = ?1')
      .bind(gameId)
      .first<{ kith_campaign_id: string }>()
    if (link === null) return false
    const kithCampaignId = link.kith_campaign_id
    const game = await gameFor(db, kithCampaignId)
    if (game === null || game === 'ambiguous' || game.gameId !== gameId) return false
    if (!unasked) {
      // A join asks afresh: an answer kept from an earlier seat no longer stands.
      await db
        .prepare('delete from kith_seat_asks where game_id = ?1 and discord_id = ?2')
        .bind(gameId, discordId)
        .run()
    } else {
      const kept = await db
        .prepare(
          'select 1 from kith_seat_asks where game_id = ?1 and discord_id = ?2 and kith_campaign_id = ?3'
        )
        .bind(gameId, discordId, kithCampaignId)
        .first()
      if (kept !== null) return false
    }
    try {
      await siteGateway(kith, discordId).seat(kithCampaignId)
    } catch (error) {
      // Kith's own no (ended, full, removed) stands.
      if (refused(error)) await keepSeatAnswer(db, gameId, discordId, kithCampaignId)
      throw error
    }
    await keepSeatAnswer(db, gameId, discordId, kithCampaignId)
    return true
  } catch (error) {
    console.warn(`[kith] seat at the Kith table for ${gameId} failed`, error)
    return false
  }
}

/** Kith's read of one campaign, `GET /v1/campaigns/{id}`. */
const CAMPAIGN_READ = /^\/v1\/campaigns\/[^/]+$/

/**
 * `kith`, noting whether Kith answered a 404 (a table it won't show this
 * viewer), which `kithTableOf` answers as null just as it does Kith away.
 */
export function notingHidden(kith: KithBinding): { binding: KithBinding; hidden: () => boolean } {
  let hidden = false
  return {
    binding: {
      fetch: async (request) => {
        const response = await kith.fetch(request)
        // The campaign's own read: not its sessions, nor anything else Kith may not have.
        if (response.status === 404 && CAMPAIGN_READ.test(new URL(request.url).pathname))
          hidden = true
        return response
      },
    },
    hidden: () => hidden,
  }
}
