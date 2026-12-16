import { describe, expect, test } from 'bun:test'
import { MessageFlags } from 'discord-api-types/v10'
import type { ChannelPlace } from 'game-domain/botWire'
import { BOT_RELAY_CHANNEL_PATH, BOT_RELAY_POST_ROLL_PATH } from 'game-domain/botWire'
import type { RelayPostResult as PostRollRelayResponse } from 'kithtown/bot/relay'
import {
  RELAY_POST_ALERT_PATH as BOT_RELAY_POST_ALERT_PATH,
  RELAY_POST_STOP_PATH as BOT_RELAY_POST_STOP_PATH,
} from 'kithtown/bot/relay'
import { Relay } from '../relay'
import { withFetchStub } from './stubFetch'

/**
 * The relay: the site Worker posting a Play roll or a Stop Sign into a bound
 * channel through the bot, over its service binding (`src/worker/relay.ts`).
 * Discord is `fetch`, stubbed per test.
 */

const stubFetch = withFetchStub()

function env(overrides: Partial<Env> = {}): Env {
  return {
    DISCORD_PUBLIC_KEY: 'ab'.repeat(32),
    DISCORD_APPLICATION_ID: '111111111111111111',
    DISCORD_TOKEN: 'a-token',
    ...overrides,
  } as Env
}

/** The site's `BOT` binding, as the site calls it (`relayUrl`). */
const relay = (request: Request, e: Env = env()) => new Relay({} as never, e).fetch(request)

function relayRequest(body: unknown, path = BOT_RELAY_POST_ROLL_PATH): Request {
  return new Request(`https://relay${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

const ROLL = {
  channelId: '123456789012345678',
  tableName: 'Core Mechanic',
  rolls: [14],
  roller: 'Roach-Boy',
  ownerDiscordId: '999',
}

describe('the post-roll relay', () => {
  test('posts the roll card to the channel with the bot token', async () => {
    let posted: { url: string; auth: string | null; body: Record<string, unknown> } | null = null
    stubFetch(async (input, init) => {
      posted = {
        url: String(input),
        auth: new Headers(init?.headers).get('authorization'),
        body: JSON.parse(String(init?.body)) as Record<string, unknown>,
      }
      return Response.json({ id: 'msg-1' }, { status: 200 })
    })

    const res = await relay(relayRequest(ROLL))
    const body = (await res.json()) as PostRollRelayResponse

    expect(res.status).toBe(200)
    expect(body).toEqual({ ok: true, messageId: 'msg-1' })
    if (posted === null) throw new Error('nothing was posted')
    const sent = posted as { url: string; auth: string | null; body: Record<string, unknown> }
    expect(sent.url).toBe(`https://discord.com/api/v10/channels/${ROLL.channelId}/messages`)
    expect(sent.auth).toBe('Bot a-token')
    // The `/su roll` card: public Components V2, with the roller named.
    expect(sent.body.flags).toBe(MessageFlags.IsComponentsV2)
    const json = JSON.stringify(sent.body.components)
    expect(json).toContain('rolled by Roach-Boy')
    expect(json).toContain('Roll again')
    expect(json).toContain('See table')
    // Only Discord's keys, and mention-inert: the roller's name is player text.
    expect(sent.body.allowed_mentions).toEqual({ parse: [] })
    expect(Object.keys(sent.body).sort()).toEqual(['allowed_mentions', 'components', 'flags'])
  })

  test('a roller named like a mention pings nobody', async () => {
    let sent: Record<string, unknown> | null = null
    stubFetch(async (_input, init) => {
      sent = JSON.parse(String(init?.body)) as Record<string, unknown>
      return Response.json({ id: 'msg-2' }, { status: 200 })
    })
    await relay(relayRequest({ ...ROLL, roller: '@everyone <@&42>' }))
    expect(sent).toMatchObject({ allowed_mentions: { parse: [] } })
  })

  test('a Discord refusal comes back worded for the roller', async () => {
    stubFetch(async () =>
      Response.json({ message: 'Missing Access', code: 50001 }, { status: 403 })
    )
    const res = await relay(relayRequest(ROLL))
    const body = (await res.json()) as PostRollRelayResponse
    expect(body.ok).toBe(false)
    if (body.ok) return
    expect(body.status).toBe(403)
    expect(body.message).toContain('cannot post')
  })

  test('a deleted channel says so', async () => {
    stubFetch(async () =>
      Response.json({ message: 'Unknown Channel', code: 10003 }, { status: 404 })
    )
    const body = (await (await relay(relayRequest(ROLL))).json()) as PostRollRelayResponse
    expect(body).toMatchObject({ ok: false, status: 404 })
  })

  test.each([
    [
      'another refusal names its status',
      400,
      { message: 'Bad', code: 50035 },
      'refused the post (400)',
    ],
    ['a server error names its status', 500, 'oops', 'refused the post (500)'],
    [
      'a rate limit says to wait',
      429,
      { message: 'Slow', retry_after: 1, global: false },
      'rate-limiting',
    ],
  ])('%s', async (_label, status, body, words) => {
    stubFetch(async () =>
      typeof body === 'string'
        ? new Response(body, { status })
        : Response.json(body, {
            status,
            headers: { 'retry-after': '1', 'x-ratelimit-scope': 'user' },
          })
    )
    const answered = (await (await relay(relayRequest(ROLL))).json()) as PostRollRelayResponse
    expect(answered.ok).toBe(false)
    if (answered.ok) return
    expect(answered.message).toContain(words)
  })

  test('Discord out of reach is said, not thrown', async () => {
    stubFetch(async () => {
      throw new Error('connect ECONNREFUSED')
    })
    const answered = (await (await relay(relayRequest(ROLL))).json()) as PostRollRelayResponse
    expect(answered).toMatchObject({
      ok: false,
      status: null,
      message: 'Discord could not be reached.',
    })
  })

  test('answers no other path or method', async () => {
    expect((await relay(relayRequest(ROLL, '/relay/elsewhere'))).status).toBe(404)
    const get = new Request(`https://relay${BOT_RELAY_POST_ROLL_PATH}`)
    expect((await relay(get)).status).toBe(404)
  })

  test.each([
    ['no channel', { ...ROLL, channelId: '' }],
    ['a die off the d20', { ...ROLL, rolls: [21] }],
    ['three dice', { ...ROLL, rolls: [1, 2, 3] }],
    ['a separator in the table name', { ...ROLL, tableName: 'Core|Mechanic' }],
  ])('refuses %s without calling Discord', async (_label, body) => {
    let called = false
    stubFetch(async () => {
      called = true
      return Response.json({ id: 'x' })
    })
    const res = await relay(relayRequest(body))
    expect(res.status).toBe(400)
    expect(((await res.json()) as PostRollRelayResponse).ok).toBe(false)
    expect(called).toBe(false)
  })

  test('an unknown table is a failure with a reason, not a crash', async () => {
    const res = await relay(relayRequest({ ...ROLL, tableName: 'No Such Table' }))
    const body = (await res.json()) as PostRollRelayResponse
    expect(res.status).toBe(422)
    expect(body.ok).toBe(false)
  })
})

describe('the post-stop relay', () => {
  const stop = (body: unknown) => relayRequest(body, BOT_RELAY_POST_STOP_PATH)

  test("posts the Stop Sign's fixed words to the channel", async () => {
    let sent: { url: string; body: Record<string, unknown> } | null = null
    stubFetch(async (input, init) => {
      sent = { url: String(input), body: JSON.parse(String(init?.body)) as Record<string, unknown> }
      return Response.json({ id: 'msg-2' }, { status: 200 })
    })

    const res = await relay(stop({ channelId: ROLL.channelId }))
    expect((await res.json()) as PostRollRelayResponse).toEqual({ ok: true, messageId: 'msg-2' })
    if (sent === null) throw new Error('nothing was posted')
    const posted = sent as { url: string; body: Record<string, unknown> }
    expect(posted.url).toBe(`https://discord.com/api/v10/channels/${ROLL.channelId}/messages`)
    expect(posted.body.flags).toBe(MessageFlags.IsComponentsV2)
    expect(JSON.stringify(posted.body.components)).toContain('the game is paused')
    expect(JSON.stringify(posted.body.components)).toContain(
      'Someone at the table pressed the stop sign.'
    )
  })

  test('refuses a channel that is not a snowflake', async () => {
    const res = await relay(stop({ channelId: 'general' }))
    expect(res.status).toBe(400)
  })

  test('a Discord refusal comes back in words', async () => {
    stubFetch(async () =>
      Response.json({ message: 'Missing Access', code: 50001 }, { status: 403 })
    )
    const body = (await (
      await relay(stop({ channelId: ROLL.channelId }))
    ).json()) as PostRollRelayResponse
    expect(body).toMatchObject({ ok: false, status: 403 })
  })
})

describe('the post-alert relay', () => {
  const alert = (body: unknown) => relayRequest(body, BOT_RELAY_POST_ALERT_PATH)

  test('posts the Mediator’s words, pinging nobody', async () => {
    let sent: Record<string, unknown> | null = null
    stubFetch(async (_input, init) => {
      sent = JSON.parse(String(init?.body)) as Record<string, unknown>
      return Response.json({ id: 'msg-3' }, { status: 200 })
    })
    const res = await relay(alert({ channelId: ROLL.channelId, message: 'Dust storm @everyone' }))
    expect((await res.json()) as PostRollRelayResponse).toEqual({ ok: true, messageId: 'msg-3' })
    if (sent === null) throw new Error('nothing was posted')
    const body = sent as Record<string, unknown>
    expect(JSON.stringify(body.components)).toContain('Dust storm @everyone')
    expect(JSON.stringify(body.components)).toContain('From the Mediator')
    expect(body.allowed_mentions).toEqual({ parse: [] })
  })

  test('refuses an empty alert or a channel that is not a snowflake', async () => {
    expect((await relay(alert({ channelId: ROLL.channelId, message: '  ' }))).status).toBe(400)
    expect((await relay(alert({ channelId: 'general', message: 'Hi' }))).status).toBe(400)
  })
})

describe('the channel relay', () => {
  const ask = async (channelId: unknown) =>
    relay(relayRequest({ channelId }, BOT_RELAY_CHANNEL_PATH))
  const placeOf = async (channelId: unknown) =>
    (await (await ask(channelId)).json()) as ChannelPlace

  test('reads the channel’s category and server with the bot token', async () => {
    const read: { url: string; auth: string | null }[] = []
    stubFetch(async (input, init) => {
      read.push({ url: String(input), auth: new Headers(init?.headers).get('authorization') })
      return Response.json({
        id: ROLL.channelId,
        parent_id: '222',
        guild_id: '333',
        name: 'salvage',
      })
    })
    expect(await placeOf(ROLL.channelId)).toEqual({
      categoryId: '222',
      guildId: '333',
      name: 'salvage',
    })
    expect(read).toEqual([
      { url: `https://discord.com/api/v10/channels/${ROLL.channelId}`, auth: 'Bot a-token' },
    ])
  })

  test('a channel outside a category, or one the bot cannot see, is nulls', async () => {
    stubFetch(async () => Response.json({ id: ROLL.channelId, guild_id: '333' }))
    expect(await placeOf(ROLL.channelId)).toEqual({
      categoryId: null,
      guildId: '333',
      name: null,
    })
    stubFetch(async () =>
      Response.json({ message: 'Missing Access', code: 50001 }, { status: 403 })
    )
    expect(await placeOf(ROLL.channelId)).toEqual({
      categoryId: null,
      guildId: null,
      name: null,
    })
  })

  test('refuses a channel that is not a snowflake', async () => {
    expect((await ask('general')).status).toBe(400)
  })

  test('with an Activity instance: present only where Discord runs it there, with the caller', async () => {
    const urls: string[] = []
    stubFetch(async (input) => {
      const url = String(input)
      urls.push(url)
      if (url.includes('/activity-instances/'))
        return Response.json({ location: { channel_id: ROLL.channelId }, users: ['rae'] })
      return Response.json({ id: ROLL.channelId, guild_id: '333' })
    })
    const presence = async (discordId: string, channelId = ROLL.channelId) => {
      const res = await relay(
        relayRequest({ channelId, instanceId: 'i-1', discordId }, BOT_RELAY_CHANNEL_PATH)
      )
      return ((await res.json()) as ChannelPlace).present
    }
    expect(await presence('rae')).toBe(true)
    expect(urls).toContain(
      'https://discord.com/api/v10/applications/111111111111111111/activity-instances/i-1'
    )
    expect(await presence('somebody-else')).toBe(false)
    expect(await presence('rae', '987654321098765432')).toBe(false)
    stubFetch(async (input) =>
      String(input).includes('/activity-instances/')
        ? Response.json({ message: 'Unknown', code: 10001 }, { status: 404 })
        : Response.json({ id: ROLL.channelId })
    )
    expect(await presence('rae')).toBe(false)
  })
})
