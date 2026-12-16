import type { BotRelay } from 'game-domain/botWire'
import type { RelayClient, RelayPostResult } from 'kithtown/bot/relay'
import { relayClient } from 'kithtown/bot/relay'
import type { SharedDb } from './db'

/**
 * A Game room's posts to the table's Discord channel, through the bot Worker's
 * relay (`apps/discord-bot/src/worker/relay.ts`): the Stop Sign (the bot's
 * fixed words), the Mediator's alert (Tell the table, its words) and the
 * table's events (what members did, one line each). While a
 * channel is bound everything posts there, with no opt-in; unbinding is how it
 * stops.
 *
 * The channel is the Game's, or, with none bound, a table runner's own (as
 * their rolls fall back to it, `rollChannel`). Never whoever showed the Stop
 * Sign's: their channel would name them, and the Stop Sign never says who.
 *
 * The posts are the kit's relay (`kithtown/bot/relay`); the bot sets each in
 * its own containers. `BOT` is the Worker's service binding to the bot (`wrangler.jsonc`, not on
 * a Preview); unbound, nothing posts and the log says why. The table has
 * already seen it in Play by then, so a failure is only logged.
 */

/** What posting needs from the Worker's environment. */
export type StopSignEnv = { SHARED?: SharedDb; BOT?: BotRelay }

/** The Stop Sign, to the table's channel. */
export function postStopSign(
  env: StopSignEnv,
  gameId: string,
  /** The table runners' Discord ids, whose own channel stands in for an unbound Game's. */
  runners: readonly string[] = []
): Promise<void> {
  return postToTable(env, gameId, runners, 'stopSign', (relay, channelId) =>
    relay.stop({ channelId })
  )
}

/** The Mediator's alert (Tell the table), to the table's channel. */
export function postTableAlert(
  env: StopSignEnv,
  gameId: string,
  message: string,
  runners: readonly string[] = []
): Promise<void> {
  return postToTable(env, gameId, runners, 'alert', (relay, channelId) =>
    relay.alert({ channelId, message })
  )
}

/**
 * The table's events (`rooms/game/events.ts`), to the Game's bound channel
 * only: with none bound nothing posts, since a runner's own channel is theirs
 * and not the table's log.
 */
export function postTableEvents(
  env: StopSignEnv,
  gameId: string,
  lines: readonly string[]
): Promise<void> {
  return postToTable(env, gameId, [], 'events', (relay, channelId) =>
    relay.events({ channelId, lines })
  )
}

async function postToTable(
  env: StopSignEnv,
  gameId: string,
  runners: readonly string[],
  what: string,
  post: (relay: RelayClient, channelId: string) => Promise<RelayPostResult>
): Promise<void> {
  if (!env.BOT || !env.SHARED) {
    console.error(`[${what}] SHARED and BOT must both be bound to post`)
    return
  }
  const channel = await tableChannel(env.SHARED, gameId, runners)
  if (channel === null) return
  const answer = await post(relayClient(env.BOT), channel)
  if (!answer.ok)
    console.warn(`[${what}] post to ${channel} failed (${answer.status})`, answer.message)
}

/**
 * The Game's bound channel, else the first table runner's own (solo) one; null
 * when there is neither. Read here, not through `channelBindings.ts`, whose
 * Game reads pull the link previews' components into the room's bundle.
 */
async function tableChannel(
  db: SharedDb,
  gameId: string,
  runners: readonly string[]
): Promise<string | null> {
  const game = await db
    .prepare('select channel_id as channelId from channel_bindings where game_id = ?1')
    .bind(gameId)
    .first<{ channelId: string }>()
  if (game !== null) return game.channelId
  for (const runner of runners) {
    const own = await db
      .prepare(
        'select channel_id as channelId from channel_bindings where game_id is null and bound_by = ?1'
      )
      .bind(runner)
      .first<{ channelId: string }>()
    if (own !== null) return own.channelId
  }
  return null
}
