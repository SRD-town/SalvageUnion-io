/**
 * The Activity's launch, against the channel bindings (ADR-068 §6): which
 * Game opens where the Activity was launched, and the one-tap bind that makes
 * a Game open there. Where the channel sits (its category and server) is the
 * bot's to read, with its token (`BOT_RELAY_CHANNEL_PATH`); without the bot,
 * the channel alone is matched.
 */

import type { BindableChannel, BotRelay, ChannelPlace, PlacesAnswer } from 'game-domain/botWire'
import { BOT_RELAY_CHANNEL_PATH, BOT_RELAY_PLACES_PATH } from 'game-domain/botWire'
import { mayBindChannel } from 'game-domain/games/discord'
import { relayUrl } from 'kithtown/bot/relay'
import { RoomRefusal } from '../../rooms/refusal'
import { bindChannel, launchBinding } from './channelBindings'
import type { SharedDb } from './db'
import { gamesOf } from './games'

/** The refusal when Discord does not confirm the caller's Activity runs in the channel. */
export const NOT_PRESENT = 'Run it here from the Activity in that channel.'

const NOWHERE: ChannelPlace = { categoryId: null, guildId: null, name: null }

/** Where a channel sits, as the bot reads it; nowhere when it cannot say. */
async function channelPlace(
  bot: BotRelay | undefined,
  channelId: string,
  /** The Activity instance and the person to find in it, for `present`. */
  presence?: { instanceId: string; discordId: string }
): Promise<ChannelPlace> {
  if (bot === undefined || !/^\d{1,25}$/.test(channelId)) return NOWHERE
  try {
    const res = await bot.fetch(relayUrl(BOT_RELAY_CHANNEL_PATH), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ channelId, ...presence }),
      signal: AbortSignal.timeout(5_000),
    })
    if (!res.ok) return NOWHERE
    const place = (await res.json()) as Partial<ChannelPlace>
    return {
      categoryId: typeof place.categoryId === 'string' ? place.categoryId : null,
      guildId: typeof place.guildId === 'string' ? place.guildId : null,
      name: typeof place.name === 'string' ? place.name : null,
      present: place.present === true,
    }
  } catch {
    return NOWHERE
  }
}

/** A Game as the launch names it. */
type LaunchGame = { gameId: string; gameName: string }

/**
 * What the Activity opens: the Game bound where it was launched, when the
 * caller is in it; else the caller's Games they may bind here with one tap.
 */
export async function launchAnswer(
  db: SharedDb,
  bot: BotRelay | undefined,
  discordId: string,
  channelId: string
): Promise<{ game: LaunchGame | null; bindable: LaunchGame[] }> {
  const place = await channelPlace(bot, channelId)
  const bound = await launchBinding(db, { channelId, ...place })
  const games = await gamesOf(db, discordId)
  const mine = bound === null ? undefined : games.find((g) => g.gameId === bound.gameId)
  if (mine !== undefined)
    return { game: { gameId: mine.gameId, gameName: mine.name }, bindable: [] }
  return {
    game: null,
    // A Game bound here already that the caller is not in is not theirs to take.
    bindable:
      bound === null
        ? games.filter(mayBindChannel).map((g) => ({ gameId: g.gameId, gameName: g.name }))
        : [],
  }
}

/**
 * Bind the launch channel, and its category, to a Game from inside the
 * Activity: its Mediator, as `/su bind` asks (ADR-068 §6). The channel is
 * the one Discord says the caller's Activity instance runs in, with them in
 * it, never one the client merely names; unconfirmed, nothing is bound, so a
 * failed read never clears a binding's category. A channel held by another
 * Game is taken only by that Game's Mediator.
 */
export async function bindHere(
  db: SharedDb,
  bot: BotRelay | undefined,
  discordId: string,
  args: { channelId: string; gameId: string; instanceId: string }
): Promise<LaunchGame> {
  const place = await channelPlace(bot, args.channelId, {
    instanceId: args.instanceId,
    discordId,
  })
  if (place.present !== true) throw new RoomRefusal(NOT_PRESENT)
  const result = await bindChannel(db, discordId, {
    channelId: args.channelId,
    gameId: args.gameId,
    channelName: place.name,
    categoryId: place.categoryId,
    guildId: place.guildId,
  })
  if (!result.ok) throw new RoomRefusal(result.message ?? 'That channel could not be bound.')
  return { gameId: args.gameId, gameName: result.binding.gameName ?? '' }
}

/**
 * The servers and text channels the caller may bind a Game to from the site
 * (`BOT_RELAY_PLACES_PATH`): where the bot is installed and the caller is a
 * member who can see the channel. Without the bot, none.
 */
export async function bindablePlaces(
  bot: BotRelay | undefined,
  discordId: string
): Promise<PlacesAnswer> {
  if (bot === undefined) return { servers: [] }
  try {
    const res = await bot.fetch(relayUrl(BOT_RELAY_PLACES_PATH), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ discordId }),
      signal: AbortSignal.timeout(10_000),
    })
    if (!res.ok) return { servers: [] }
    const answer = (await res.json()) as Partial<PlacesAnswer>
    return { servers: Array.isArray(answer.servers) ? answer.servers : [] }
  } catch {
    return { servers: [] }
  }
}

/** The refusal when the picked channel is not one the bot says the caller may bind. */
export const NOT_YOURS_TO_BIND = 'You can no longer bind that channel. Pick another.'

/**
 * Bind a Game to a channel picked on the site, with no command run: only a
 * channel the bot says, now, the caller can see, and with the category and
 * server it sits in, as `/su bind` would.
 */
export async function bindPicked(
  db: SharedDb,
  bot: BotRelay | undefined,
  discordId: string,
  args: { gameId: string; channelId: string }
): Promise<LaunchGame> {
  const { servers } = await bindablePlaces(bot, discordId)
  let picked: { channel: BindableChannel; guildId: string } | null = null
  for (const server of servers) {
    const channel = server.channels.find((c) => c.channelId === args.channelId)
    if (channel !== undefined) picked = { channel, guildId: server.guildId }
  }
  if (picked === null) throw new RoomRefusal(NOT_YOURS_TO_BIND)
  const result = await bindChannel(db, discordId, {
    channelId: args.channelId,
    gameId: args.gameId,
    channelName: picked.channel.name,
    categoryId: picked.channel.categoryId,
    guildId: picked.guildId,
  })
  if (!result.ok) throw new RoomRefusal(result.message ?? 'That channel could not be bound.')
  return { gameId: args.gameId, gameName: result.binding.gameName ?? '' }
}
