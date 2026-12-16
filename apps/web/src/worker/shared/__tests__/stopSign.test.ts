import { describe, expect, spyOn, test } from 'bun:test'
import {
  RELAY_POST_ALERT_PATH as BOT_RELAY_POST_ALERT_PATH,
  RELAY_POST_STOP_PATH as BOT_RELAY_POST_STOP_PATH,
} from 'kithtown/bot/relay'
import { postStopSign, postTableAlert } from '../stopSign'
import { testDb } from './d1'

function bound() {
  const db = testDb()
  db.sqlite
    .query(
      `insert into channel_bindings (channel_id, game_id, bound_by, channel_name, bound_at)
       values ('c-1', 'g-1', 'd-med', 'table', 0)`
    )
    .run()
  return db
}

/** A bot relay that answers `answer`, recording each request. */
function relay(answer: () => Promise<Response>) {
  const calls: { url: string; init?: RequestInit }[] = []
  const BOT = {
    fetch: async (url: string, init?: RequestInit) => {
      calls.push({ url, init })
      return answer()
    },
  }
  return { calls, BOT }
}

const ok = () => Promise.resolve(Response.json({ ok: true, messageId: 'm1' }))

describe('posting the Stop Sign', () => {
  test('asks the bot to post in the Game’s bound channel, over its binding', async () => {
    const { calls, BOT } = relay(ok)
    await postStopSign({ SHARED: bound(), BOT }, 'g-1')
    expect(calls).toHaveLength(1)
    expect(new URL(calls[0]?.url ?? '').pathname).toBe(BOT_RELAY_POST_STOP_PATH)
    expect(JSON.parse(String(calls[0]?.init?.body))).toEqual({ channelId: 'c-1' })
  })

  test('posts nothing for an unbound Game or a Worker without the binding', async () => {
    const { calls, BOT } = relay(ok)
    await postStopSign({ SHARED: bound(), BOT }, 'g-2')
    const errors = spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      await postStopSign({ SHARED: bound() }, 'g-1')
    } finally {
      errors.mockRestore()
    }
    expect(calls).toEqual([])
  })

  test('an unbound Game falls back to a table runner’s own channel, never the shower’s', async () => {
    const db = bound()
    db.sqlite
      .query(
        `insert into channel_bindings (channel_id, game_id, bound_by, channel_name, bound_at)
         values ('c-player', null, 'd-player', 'mine', 0), ('c-med', null, 'd-med', 'haven', 0)`
      )
      .run()
    const { calls, BOT } = relay(ok)
    await postStopSign({ SHARED: db, BOT }, 'g-2')
    await postStopSign({ SHARED: db, BOT }, 'g-2', ['d-nobody', 'd-med'])
    await postStopSign({ SHARED: db, BOT }, 'g-1', ['d-med'])
    expect(calls.map((c) => JSON.parse(String(c.init?.body)))).toEqual([
      { channelId: 'c-med' },
      { channelId: 'c-1' },
    ])
  })

  test('a refusal or an unreachable bot is only logged', async () => {
    const warn = spyOn(console, 'warn').mockImplementation(() => undefined)
    try {
      const refused = relay(() =>
        Promise.resolve(Response.json({ ok: false, status: 403, message: 'no' }, { status: 502 }))
      )
      await postStopSign({ SHARED: bound(), BOT: refused.BOT }, 'g-1')
      const down = relay(() => Promise.reject(new Error('offline')))
      await postStopSign({ SHARED: bound(), BOT: down.BOT }, 'g-1')
      const garbled = relay(() => Promise.resolve(new Response('not json')))
      await postStopSign({ SHARED: bound(), BOT: garbled.BOT }, 'g-1')
      expect(refused.calls.length + down.calls.length + garbled.calls.length).toBe(3)
      expect(warn).toHaveBeenCalledTimes(3)
    } finally {
      warn.mockRestore()
    }
  })
})

describe('posting the Mediator’s alert', () => {
  test('asks the bot to post its words in the table’s channel, or a runner’s own', async () => {
    const db = bound()
    db.sqlite
      .query(
        `insert into channel_bindings (channel_id, game_id, bound_by, channel_name, bound_at)
         values ('c-med', null, 'd-med', 'haven', 0)`
      )
      .run()
    const { calls, BOT } = relay(ok)
    await postTableAlert({ SHARED: db, BOT }, 'g-1', 'Dust storm')
    await postTableAlert({ SHARED: db, BOT }, 'g-2', 'Dust storm', ['d-med'])
    await postTableAlert({ SHARED: db, BOT }, 'g-2', 'Dust storm')
    expect(calls.map((c) => new URL(c.url).pathname)).toEqual([
      BOT_RELAY_POST_ALERT_PATH,
      BOT_RELAY_POST_ALERT_PATH,
    ])
    expect(calls.map((c) => JSON.parse(String(c.init?.body)))).toEqual([
      { channelId: 'c-1', message: 'Dust storm' },
      { channelId: 'c-med', message: 'Dust storm' },
    ])
  })
})
