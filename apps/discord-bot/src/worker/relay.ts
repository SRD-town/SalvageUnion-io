/**
 * The relay: the site Worker asking the bot to post into a bound channel, over
 * its `BOT` service binding. The kit's relay (`kithtown/bot/relay`) carries
 * the posts every game's bot shares, set in this bot's containers: a Stop Sign
 * (`stopSignContainer`), the Mediator's alert to the table
 * (`tableAlertContainer`) and the table's events (`tableEventsContainer`).
 * This game adds a Play roll (`channelBindings.postRoll`, wire shapes in
 * `game-domain/botWire`) and two reads with the token: a channel's place and
 * the places a person may bind.
 *
 * The bot is the one place holding both the bot token and the roll card, so
 * the site sends the roll and the bot renders it with `buildPostedRollMessage`:
 * the message in the channel is exactly the card `/su roll` posts, with its
 * `↻ Roll again` (only the roller's) and `See table` buttons. It is posted as
 * a NEW message with the bot token, since there is no interaction to answer.
 *
 * Reached only over the site's service binding (`Relay`, its `BOT`), never
 * from the internet, so it presents no secret.
 *
 * Every failure answers with a sentence fit for the roller, because Play shows
 * it in the Feed: posting is never allowed to fail silently.
 */

import { WorkerEntrypoint } from 'cloudflare:workers'
import { DiscordAPIError, HTTPError } from '@discordjs/rest'
import { Routes } from 'discord-api-types/v10'
import type { ChannelPlace, PostRollRelayRequest } from 'game-domain/botWire'
import {
  BOT_RELAY_CHANNEL_PATH,
  BOT_RELAY_PLACES_PATH,
  BOT_RELAY_POST_ROLL_PATH,
  isPostableRoll,
} from 'game-domain/botWire'
import type { RelayDesign, RelayMessage, RelayRoute } from 'kithtown/bot/relay'
import { createRelay, isChannelId, relayAnswer } from 'kithtown/bot/relay'
import { buildPostedRollMessage } from '../commands/roll'
import { v2Reply } from '../container'
import { encodeRollResult } from '../customId'
import { reportError } from '../reportError'
import { stopSignContainer } from '../stopSignContainer'
import { tableAlertContainer } from '../tableAlertContainer'
import { tableEventsContainer } from '../tableEventsContainer'
import type { MessagePayload } from '../wire'
import { oneShotRest } from './oneShotRest'
import { handlePlaces } from './places'

/** A built message as the relay posts it: only the keys Discord reads (`toWire` adds the rest). */
function relayMessage(payload: MessagePayload): RelayMessage {
  return {
    ...(typeof payload.content === 'string' ? { content: payload.content } : {}),
    ...(payload.components !== undefined ? { components: payload.components } : {}),
    ...(payload.flags !== undefined ? { flags: payload.flags } : {}),
  }
}

/** This bot's design for the kit's posts: its own containers. */
const design: RelayDesign = {
  stop: () => v2Reply(stopSignContainer()),
  alert: ({ message }) => v2Reply(tableAlertContainer(message)),
  events: ({ lines }) => v2Reply(tableEventsContainer(lines)),
}

/** A request body is a roll the card can replay, or null. */
function parseRequest(body: unknown): PostRollRelayRequest | null {
  const raw = body as Partial<PostRollRelayRequest> | null
  if (raw === null || typeof raw !== 'object') return null
  const { channelId, tableName, rolls, roller, ownerDiscordId, label } = raw
  if (!isChannelId(channelId)) return null
  // `|` separates the parts of a roll result (`encodeRollResult`).
  if (typeof tableName !== 'string' || tableName.includes('|')) return null
  if (!Array.isArray(rolls) || !isPostableRoll(tableName, rolls)) return null
  return {
    channelId,
    tableName,
    rolls,
    ...(typeof roller === 'string' && roller.length > 0 ? { roller } : {}),
    ...(typeof ownerDiscordId === 'string' && ownerDiscordId.length > 0 ? { ownerDiscordId } : {}),
    ...(typeof label === 'string' && label.trim().length > 0 ? { label } : {}),
  }
}

/** `POST BOT_RELAY_POST_ROLL_PATH`: the roll card, posted. */
const postRoll: RelayRoute = async (body, post) => {
  const parsed = parseRequest(body)
  if (parsed === null) {
    return relayAnswer({ ok: false, status: null, message: 'That roll cannot be posted.' }, 400)
  }
  const message = buildPostedRollMessage(
    encodeRollResult(parsed.tableName, parsed.rolls),
    parsed.roller,
    parsed.ownerDiscordId,
    parsed.label
  )
  if ('error' in message) {
    return relayAnswer({ ok: false, status: null, message: message.error }, 422)
  }
  return relayAnswer(await post(parsed.channelId, relayMessage(message)))
}

/**
 * Handle `POST BOT_RELAY_CHANNEL_PATH`: the category and server of a channel
 * (ADR-068 §6), read with the bot token. A channel the bot cannot see, or a
 * refusal, is nulls: the site then falls back to the channel or the server.
 */
async function handleChannel(request: Request, env: Env): Promise<Response> {
  const body = (await request.json().catch(() => null)) as {
    channelId?: unknown
    instanceId?: unknown
    discordId?: unknown
  } | null
  const none: ChannelPlace = { categoryId: null, guildId: null, name: null }
  if (!isChannelId(body?.channelId)) return Response.json(none, { status: 400 })
  const { channelId, instanceId, discordId } = body
  try {
    const channel = (await oneShotRest(env.DISCORD_TOKEN).get(Routes.channel(channelId))) as {
      parent_id?: string | null
      guild_id?: string
      name?: string | null
    }
    const place: ChannelPlace = {
      categoryId: channel.parent_id ?? null,
      guildId: channel.guild_id ?? null,
      name: channel.name ?? null,
    }
    if (typeof instanceId === 'string' && typeof discordId === 'string') {
      place.present = await presentIn(env, instanceId, channelId, discordId)
    }
    return Response.json(place)
  } catch (error) {
    if (!(error instanceof DiscordAPIError || error instanceof HTTPError)) {
      reportError(error, { fn: 'handleChannel' })
    }
    return Response.json(none)
  }
}

/**
 * Whether Discord says the Activity instance `instanceId` runs in `channelId`
 * with `discordId` in it: what lets the site trust a launch channel the
 * Activity names. Any refusal is no.
 */
async function presentIn(
  env: Env,
  instanceId: string,
  channelId: string,
  discordId: string
): Promise<boolean> {
  if (!/^[\w-]{1,100}$/.test(instanceId)) return false
  try {
    const instance = (await oneShotRest(env.DISCORD_TOKEN).get(
      `/applications/${env.DISCORD_APPLICATION_ID}/activity-instances/${instanceId}`
    )) as { location?: { channel_id?: string }; users?: unknown[] }
    return instance.location?.channel_id === channelId && (instance.users ?? []).includes(discordId)
  } catch (error) {
    if (!(error instanceof DiscordAPIError || error instanceof HTTPError)) {
      reportError(error, { fn: 'presentIn' })
    }
    return false
  }
}

/** @public The site's way to post (its `BOT` service binding names it as its `entrypoint`). */
export class Relay extends WorkerEntrypoint<Env> {
  override fetch(request: Request): Promise<Response> {
    const { pathname } = new URL(request.url)
    if (request.method === 'POST' && pathname === BOT_RELAY_CHANNEL_PATH)
      return handleChannel(request, this.env)
    if (request.method === 'POST' && pathname === BOT_RELAY_PLACES_PATH)
      return handlePlaces(request, this.env)
    return createRelay({
      token: this.env.DISCORD_TOKEN,
      design,
      routes: { [BOT_RELAY_POST_ROLL_PATH]: postRoll },
      onError: (error) => reportError(error, { fn: 'Relay' }),
    })(request)
  }
}
