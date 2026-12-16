/**
 * Games as the other rooms see them: a Game's name and Mediator, who
 * is in it, and its invite code. Each Game room writes its own rows when they
 * change (`roomRows.ts`); an account room lists its Games from here, and an
 * invite link is looked up here before any room is woken.
 */

import type { InvitePreviewAnswer } from '../../lib/linkPreview/previewSummary'
import type { SharedDb } from './db'

/** One member's place in a Game. */
export type MembershipRow = {
  gameId: string
  discordId: string
  mediator: boolean
}

/** A Game the account belongs to, as its lists draw it. */
export type MemberGame = { gameId: string; name: string; mediator: boolean }

type MemberGameColumns = { game_id: string; name: string; mediator: number }

/** Every Game an account belongs to, by name. */
export async function gamesOf(db: SharedDb, discordId: string): Promise<MemberGame[]> {
  const { results } = await db
    .prepare(
      `select g.game_id, g.name, m.mediator from memberships m
       join games g on g.game_id = m.game_id
       where m.discord_id = ?1 order by g.name`
    )
    .bind(discordId)
    .all<MemberGameColumns>()
  return results.map((row) => ({
    gameId: row.game_id,
    name: row.name,
    mediator: row.mediator === 1,
  }))
}

/** The id of every Game the shared database has an account in, whether or not its `games` row is there. */
export async function membershipGameIds(db: SharedDb, discordId: string): Promise<string[]> {
  const { results } = await db
    .prepare('select game_id from memberships where discord_id = ?1')
    .bind(discordId)
    .all<{ game_id: string }>()
  return results.map((row) => row.game_id)
}

/**
 * Every Game a player is in, as export and deletion both read it: the Games
 * their own room noted (before the act reached the Game) beside the shared
 * database's memberships (written once the Game's publish lands).
 */
export async function playerGameIds(
  db: SharedDb,
  discordId: string,
  noted: readonly string[]
): Promise<string[]> {
  return [...new Set([...noted, ...(await membershipGameIds(db, discordId))])]
}

/** One member's place in one Game, or null when they are not in it. */
export async function membershipOf(
  db: SharedDb,
  gameId: string,
  discordId: string
): Promise<MembershipRow | null> {
  const row = await db
    .prepare('select mediator from memberships where game_id = ?1 and discord_id = ?2')
    .bind(gameId, discordId)
    .first<{ mediator: number }>()
  return row === null ? null : { gameId, discordId, mediator: row.mediator === 1 }
}

/**
 * The names a Game's members go by, read from their sign-in, never stored in
 * the Game: by Discord id (or `account:<Kith id>` for one tied to Kith without
 * Discord), the sign-in's name, null where the account has none.
 */
export async function memberAccountNames(
  db: SharedDb,
  gameId: string
): Promise<{ discordId: string; name: string | null }[]> {
  const { results } = await db
    .prepare(
      `select m.discord_id, a.name from memberships m
       left join accounts a on a.discord_id = m.discord_id
         or (a.discord_id is null and m.discord_id like 'account:%'
           and a.central_id = 'kith:' || substr(m.discord_id, 9))
       where m.game_id = ?1`
    )
    .bind(gameId)
    .all<{ discord_id: string; name: string | null }>()
  return results.map((row) => ({ discordId: row.discord_id, name: row.name }))
}

/** The Game an invite code joins, or null for a code that is no Game's now. */
export async function gameOfInvite(db: SharedDb, code: string): Promise<string | null> {
  const row = await db
    .prepare('select game_id from invites where code = ?1')
    .bind(code)
    .first<{ game_id: string }>()
  return row?.game_id ?? null
}

/**
 * What an invite's link preview may say: the Game's name and who mediates,
 * never the code or the crew; null for a code that is no Game's now.
 */
export async function invitePreview(
  db: SharedDb,
  code: string
): Promise<InvitePreviewAnswer | null> {
  const row = await db
    .prepare(
      `select g.name, g.mediated_by, g.description from invites i join games g on g.game_id = i.game_id
       where i.code = ?1`
    )
    .bind(code.trim().toUpperCase())
    .first<{ name: string; mediated_by: string | null; description: string | null }>()
  return row === null
    ? null
    : {
        gameName: row.name,
        mediatedBy: row.mediated_by,
        ...(row.description ? { description: row.description } : {}),
      }
}
