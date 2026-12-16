import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from 'bun:test'
import { exports } from 'cloudflare:workers'
import { FEEDBACK_REFUSAL } from 'game-domain/feedback'
import { saveAccount } from 'kithtown/worker/auth'
import { d1Sql } from 'kithtown/worker/d1'
import type { RoomDump } from 'kithtown/worker/rooms'
import { NATIVE_FETCH_GLOBALS } from '../../../test/env'
import { BUILD_FLOOR } from '../../lib/connection/buildFloorStamp'
import type { Profile } from '../../rooms/account/shelf'
import { ACCOUNT_PATHS } from '../../rooms/routes'
import type { AccountExport, Me } from '../accountRoutes'
import { accountExportOf, isAccountPath, serveAccount } from '../accountRoutes'
import type { Identity } from '../auth/index'
import { publishGame, testDb } from '../shared/__tests__/d1'
import type { ArchiveBucket, BackupRooms } from '../shared/backups'
import { bumpUsage } from '../shared/signals'

/**
 * The account's Worker routes, over the shared database in memory and an
 * account room stand-in: who is asking is handed in, as `identityOf` would.
 */

const ORIGIN = 'https://salvageunion.io'
const PLAYER: Identity = { accountId: 'u-1', discordId: 'd-1', admin: false }
const ADMIN: Identity = { ...PLAYER, admin: true }

const namespaces = exports as Record<string, unknown>

// happy-dom's Request drops `origin`; the Worker's is the runtime's own.
const happyDom: Partial<typeof NATIVE_FETCH_GLOBALS> = {}
beforeAll(() => {
  for (const key of Object.keys(NATIVE_FETCH_GLOBALS) as (keyof typeof NATIVE_FETCH_GLOBALS)[])
    Object.assign(happyDom, { [key]: globalThis[key] })
  Object.assign(globalThis, NATIVE_FETCH_GLOBALS)
})
afterAll(() => {
  Object.assign(globalThis, happyDom)
})
let profile: Profile = { displayName: null, avatarUrl: null }
let discordName: string | null = null
let noted: string[] = []
let db: ReturnType<typeof testDb>

beforeEach(async () => {
  db = testDb()
  profile = { displayName: null, avatarUrl: null }
  discordName = 'rosa'
  noted = []
  await saveAccount(
    d1Sql(db as never),
    {
      accountId: 'u-1',
      discordId: 'd-1',
      testEmail: null,
      name: 'rosa',
      avatarUrl: 'https://cdn/discord.png',
      email: 'rosa@example.com',
    },
    1
  )
  namespaces.AccountRoom = {
    getByName: (name: string) => ({
      profile: async (actor: string) => (actor === name ? profile : null),
      setProfile: async (_actor: string, patch: Partial<Profile>) => {
        profile = { ...profile, ...patch }
      },
      gameIds: async () => noted,
      noteDiscordName: async (_actor: string, name: string | null) => {
        const changed = name !== discordName
        discordName = name
        return changed
      },
      exportFor: async () => ({
        pilots: [{ id: 'p1' }],
        mechs: [],
        npcs: [],
        mechPatterns: [],
        encounters: [],
      }),
    }),
  }
})

afterEach(() => {
  delete namespaces.AccountRoom
})

function call(
  path: string,
  who: Identity | null,
  body?: unknown,
  origin = ORIGIN,
  extra: { ARCHIVE?: ArchiveBucket; rooms?: BackupRooms } = {}
) {
  const request = new Request(`${ORIGIN}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { origin, 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  return serveAccount(
    request,
    { SHARED: db as never, ARCHIVE: extra.ARCHIVE },
    async () => who,
    () => extra.rooms ?? { dump: async () => DUMP, restore: async () => {} }
  )
}

const DUMP: RoomDump = { format: 1, schema: 1, tables: { units: [{ id: 'u-1' }] } }

describe('the account’s routes', () => {
  test('are named under the rooms’ path', () => {
    expect(isAccountPath(ACCOUNT_PATHS.me)).toBe(true)
    expect(isAccountPath(`${ACCOUNT_PATHS.me}/x`)).toBe(false)
  })

  test('me: the Discord name and avatar until the player sets their own; null signed out', async () => {
    expect(await (await call(ACCOUNT_PATHS.me, null)).json()).toBeNull()
    const me = (await (await call(ACCOUNT_PATHS.me, PLAYER)).json()) as Me
    expect(me).toEqual({
      _id: 'u-1',
      discordId: 'd-1',
      displayName: 'rosa',
      avatarUrl: 'https://cdn/discord.png',
      email: 'rosa@example.com',
      admin: false,
    })
    expect((await call(ACCOUNT_PATHS.profile, PLAYER, { displayName: 'Bonesaw' })).status).toBe(200)
    const after = (await (await call(ACCOUNT_PATHS.me, PLAYER)).json()) as Me
    expect(after.displayName).toBe('Bonesaw')
  })

  test('a name the player sets reaches the roster of every Game they are in', async () => {
    await publishGame(db, 'g-1', {
      name: 'Reclamation',
      mediatedBy: null,
      members: [{ discordId: 'd-1', mediator: false }],
    })
    const acts: unknown[] = []
    namespaces.GameRoom = {
      getByName: (gameId: string) => ({
        act: async (actor: string, name: string, args: unknown) => {
          acts.push({ gameId, actor, name, args })
          return { ok: true, value: null }
        },
      }),
    }
    try {
      await call(ACCOUNT_PATHS.profile, PLAYER, { displayName: 'Bonesaw' })
    } finally {
      delete namespaces.GameRoom
    }
    expect(acts).toEqual([
      {
        gameId: 'g-1',
        actor: 'd-1',
        name: 'updateProfile',
        args: { profile: { displayName: 'Bonesaw', avatarUrl: 'https://cdn/discord.png' } },
      },
    ])
  })

  test('a new Discord name at sign-in reaches the room and the rosters, once', async () => {
    await publishGame(db, 'g-1', {
      name: 'Reclamation',
      mediatedBy: null,
      members: [{ discordId: 'd-1', mediator: false }],
    })
    const acts: unknown[] = []
    namespaces.GameRoom = {
      getByName: () => ({
        act: async (_actor: string, name: string, args: unknown) => {
          acts.push({ name, args })
          return { ok: true, value: null }
        },
      }),
    }
    try {
      await call(ACCOUNT_PATHS.me, PLAYER)
      expect(acts).toEqual([])
      discordName = 'old rosa'
      await call(ACCOUNT_PATHS.me, PLAYER)
      await call(ACCOUNT_PATHS.me, PLAYER)
    } finally {
      delete namespaces.GameRoom
    }
    expect(discordName).toBe('rosa')
    expect(acts).toEqual([
      {
        name: 'updateProfile',
        args: { profile: { displayName: 'rosa', avatarUrl: 'https://cdn/discord.png' } },
      },
    ])
  })

  test('a write from another origin, or signed out, is refused', async () => {
    const elsewhere = await call(
      ACCOUNT_PATHS.profile,
      PLAYER,
      { displayName: 'x' },
      'https://evil'
    )
    expect(elsewhere.status).toBe(403)
    expect((await call(ACCOUNT_PATHS.profile, null, { displayName: 'x' })).status).toBe(401)
  })

  test('export: the Shelf’s bodies, with every Game the player is in', async () => {
    await db
      .prepare(
        'insert into memberships (game_id, discord_id, mediator, organizer) values (?1, ?2, 1, 0)'
      )
      .bind('g-1', 'd-1')
      .run()
    const exportOf = (): Promise<AccountExport> => accountExportOf({ SHARED: db as never }, PLAYER)
    const mine = await exportOf()
    expect(mine.pilots).toEqual([{ id: 'p1' }])
    expect(mine.games).toEqual([{ gameId: 'g-1', mediator: true, kithTable: null }])
    // A Game the room noted whose publish has not landed is the player's too.
    noted = ['g-2']
    const both = await exportOf()
    expect(both.games).toEqual([
      { gameId: 'g-2', mediator: false, kithTable: null },
      { gameId: 'g-1', mediator: true, kithTable: null },
    ])
    expect(mine.homebrewReports).toEqual([])
  })

  test('export: a Mediator in more Games than D1 binds at once still gets their Kith links', async () => {
    noted = Array.from({ length: 150 }, (_, n) => `g-${n}`)
    await db
      .prepare(
        "insert into kith_links (game_id, kith_campaign_id, linked_at) values ('g-140', 'kith-140', 1)"
      )
      .run()
    const mine = await accountExportOf({ SHARED: db as never }, PLAYER)
    expect(mine.games).toHaveLength(150)
    expect(mine.games.find((g) => g.gameId === 'g-140')?.kithTable).toBe('kith-140')
  })

  test('export: every section deletion takes from the shared database, and nobody else’s', async () => {
    const run = (sql: string, ...binds: unknown[]) =>
      db
        .prepare(sql)
        .bind(...binds)
        .run()
    for (const owner of ['d-1', 'd-2']) {
      await run(
        "insert into homebrew_patterns (app_id, owner_id, chassis_ref, name, body, made_by, shared_at) values (?1, ?2, 'c', 'Lark', '{\"a\":1}', 'rosa', 5)",
        `hb-${owner}`,
        owner
      )
      await run(
        "insert into crew_patterns (app_id, owner_id, game_id, body, made_by, shared_at) values (?1, ?2, 'g-1', '{}', 'rosa', null)",
        `cp-${owner}`,
        owner
      )
      await run(
        "insert into public_sheets (kind, app_id, owner_id, page, preview, created_at, updated_at) values ('pilot', ?1, ?2, '/p/', 'x', 1, 2)",
        `ps-${owner}`,
        owner
      )
      await run(
        'insert into channel_bindings (channel_id, game_id, bound_by, channel_name, bound_at) values (?1, null, ?2, ?3, 3)',
        `ch-${owner}`,
        owner,
        'table'
      )
      await run(
        "insert into kith_provisions (discord_id, kith_campaign_id, game_id, made_at) values (?1, ?2, 'g-1', 4)",
        owner,
        `k-${owner}`
      )
    }
    await run(
      "insert into memberships (game_id, discord_id, mediator, organizer) values ('g-1', 'd-1', 1, 1)"
    )
    await run(
      "insert into kith_links (game_id, kith_campaign_id, linked_at) values ('g-1', 'kith-1', 6)"
    )
    await run(
      "insert into kith_adoptions (game_id, kith_campaign_id, discord_id, adopted_at) values ('g-1', 'kith-1', 'd-1', 7)"
    )
    await run(
      "insert into account_totals (discord_id, pilots, mechs, crawlers, npcs, patterns, updated_at) values ('d-1', 2, 1, 0, 0, 1, 8)"
    )
    await run(
      "insert into feedback (sender, source, kind, text, created_at) values ('discord:d-1', 'site', 'report', 'Broke', 9), ('user:u-1', 'site', 'suggestion', 'Old', 10), ('discord:d-2', 'site', 'report', 'Not mine', 11)"
    )
    await run(
      "insert into kith_seat_asks (game_id, discord_id, kith_campaign_id, answered_at) values ('g-1', 'd-1', 'kith-1', 8), ('g-1', 'd-2', 'kith-1', 9)"
    )
    const mine = await accountExportOf({ SHARED: db as never }, PLAYER)
    expect(mine.games).toEqual([{ gameId: 'g-1', mediator: true, kithTable: 'kith-1' }])
    expect(mine.kithSeatAnswers).toEqual([{ kithTable: 'kith-1', gameId: 'g-1', answeredAt: 8 }])
    expect(mine.homebrew).toEqual([
      { appId: 'hb-d-1', chassis: 'c', name: 'Lark', madeBy: 'rosa', sharedAt: 5, body: { a: 1 } },
    ])
    expect(mine.crewPatterns).toEqual([
      { appId: 'cp-d-1', gameId: 'g-1', madeBy: 'rosa', sharedAt: null, body: {} },
    ])
    expect(mine.publicSheets).toEqual([
      { kind: 'pilot', appId: 'ps-d-1', page: '/p/', createdAt: 1, updatedAt: 2 },
    ])
    expect(mine.discordChannels).toEqual([
      { channelId: 'ch-d-1', guildId: null, channelName: 'table', gameId: null, boundAt: 3 },
    ])
    expect(mine.kithProvisions).toEqual([{ kithTable: 'k-d-1', gameId: 'g-1', madeAt: 4 }])
    expect(mine.kithAdoptions).toEqual([{ kithTable: 'kith-1', gameId: 'g-1', adoptedAt: 7 }])
    expect(mine.totals).toEqual({
      pilots: 2,
      mechs: 1,
      crawlers: 0,
      npcs: 0,
      patterns: 1,
      updated_at: 8,
    })
    expect(mine.feedback.map((f) => f.text)).toEqual(['Broke', 'Old'])
  })

  test('feedback waits under the Discord id; a short note is refused in its words', async () => {
    const short = await call(ACCOUNT_PATHS.feedback, PLAYER, { kind: 'report', text: 'no' })
    expect(short.status).toBe(400)
    expect(await short.json()).toEqual({ refusal: FEEDBACK_REFUSAL.short })
    const sent = await call(ACCOUNT_PATHS.feedback, PLAYER, {
      kind: 'suggestion',
      text: 'A dark mode for the Cockpit, please',
      page: '/campaigns/',
    })
    expect(sent.status).toBe(200)
    const row = await db
      .prepare('select sender, source, page from feedback')
      .first<{ sender: string; source: string; page: string }>()
    expect(row).toEqual({ sender: 'discord:d-1', source: 'app', page: '/campaigns/' })
  })

  test('metrics are an admin’s, with the totals counted on the read', async () => {
    await bumpUsage(db, 'downtime:game')
    expect(await (await call(ACCOUNT_PATHS.metrics, PLAYER)).json()).toBeNull()
    const read = (await (await call(ACCOUNT_PATHS.metrics, ADMIN)).json()) as {
      totals: { accounts: number }
      weeks: { counts: Record<string, number> }[]
    }
    expect(read.totals.accounts).toBe(0)
    expect(read.weeks[0]?.counts['downtime:game']).toBe(1)
  })

  test('backing up and restoring rooms are an admin’s, into and out of the archive', async () => {
    const objects = new Map<string, string>()
    const ARCHIVE: ArchiveBucket = {
      put: async (key, value) => {
        objects.set(key, value)
      },
      get: async (key) => {
        const value = objects.get(key)
        return value === undefined ? null : { text: async () => value }
      },
    }
    const restored: string[] = []
    const rooms: BackupRooms = {
      dump: async () => DUMP,
      restore: async (kind, name) => {
        restored.push(`${kind}/${name}`)
      },
    }
    const extra = { ARCHIVE, rooms }
    expect((await call(ACCOUNT_PATHS.backup, null, {}, ORIGIN, extra)).status).toBe(401)
    expect((await call(ACCOUNT_PATHS.backup, PLAYER, {}, ORIGIN, extra)).status).toBe(403)
    expect((await call(ACCOUNT_PATHS.backup, ADMIN, {})).status).toBe(503)
    const ran = (await (await call(ACCOUNT_PATHS.backup, ADMIN, {}, ORIGIN, extra)).json()) as {
      written: number
      takenAt: string
    }
    expect(ran.written).toBe(1)
    const day = ran.takenAt.slice(0, 10)
    const restore = (body: unknown, who = ADMIN) =>
      call(ACCOUNT_PATHS.restore, who, body, ORIGIN, extra)
    expect((await restore({ day, kind: 'account', name: 'd-1' }, PLAYER)).status).toBe(403)
    expect((await restore({ day: 'today', kind: 'account', name: 'd-1' })).status).toBe(400)
    expect((await restore({ day, kind: 'game', name: 'nope' })).status).toBe(404)
    expect((await restore({ day, kind: 'account', name: 'd-1' })).status).toBe(200)
    expect(restored).toEqual(['account/d-1'])
  })

  test('the build floor is anyone’s', async () => {
    expect(await (await call(ACCOUNT_PATHS.floor, null)).json()).toBe(BUILD_FLOOR)
  })
})
