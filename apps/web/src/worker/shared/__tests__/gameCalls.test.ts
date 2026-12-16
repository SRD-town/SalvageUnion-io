import { describe, expect, test } from 'bun:test'
import { BOT_RELAY_POST_ROLL_PATH } from 'game-domain/botWire'
import { applyOp } from 'game-domain/ops/applyOp'
import { relayUrl } from 'kithtown/bot/relay'
import { accountIdOf } from 'kithtown/worker/auth'
import { d1Sql } from 'kithtown/worker/d1'
import { migrateRoom as migrate } from 'kithtown/worker/rooms'
import { pilotFixture } from '../../../components/__tests__/fixtures'
import { bunSql } from '../../../rooms/__tests__/bunSql'
import type { GameActName } from '../../../rooms/game/acts'
import { runAct } from '../../../rooms/game/acts'
import { GameRoomLogic } from '../../../rooms/game/gameRoomLogic'
import { gamePublished } from '../../../rooms/publish'
import { RoomRefusal } from '../../../rooms/refusal'
import { GAME_ROOM } from '../../../rooms/schemas'
import type { GameRoomStub } from '../../roomStubs'
import type { CallDeps } from '../gameCalls'
import { gameCall } from '../gameCalls'
import { invitePreview, memberAccountNames } from '../games'
import { setUpAfter } from '../kith'
import type { ProvisionInput } from '../kithSite'
import { adopt, ProvisionRefusal, provision, seat, seated } from '../kithSite'
import { RoomPublisher } from '../roomRows'
import { publish, signedIn, testDb } from './d1'

/**
 * The Games calls over real Game room logic and the shared database in
 * memory: each room a `GameRoomLogic`, its shared rows written as the
 * Durable Object's publisher writes them.
 */

const ORG = { discordId: 'd-org', accountId: 'a-org' }
const PLAYER = { discordId: 'd-player', accountId: 'a-player' }

function world(over: Partial<CallDeps> = {}) {
  const db = testDb()
  signedIn(
    db,
    { accountId: 'a-org', discordId: 'd-org', name: 'org' },
    { accountId: 'a-player', discordId: 'd-player', name: 'Rosa' }
  )
  const games = new Map<string, GameRoomStub>()
  let ids = 0
  const game = (gameId: string): GameRoomStub => {
    const known = games.get(gameId)
    if (known !== undefined) return known
    const sql = bunSql()
    migrate(sql, GAME_ROOM)
    const logic = new GameRoomLogic(sql, { applyOp })
    const publisher = new RoomPublisher(db, `game:${gameId}`, null, () =>
      gamePublished(logic.store, gameId)
    )
    const stub = {
      act: async (actor: string, name: GameActName, args: never) =>
        runAct({ room: logic, actor, gameId, at: Date.now() }, name, args),
      republish: () => publisher.republish(),
      // The room's own disband also delivers each unit home; here it only ends the Game.
      disband: async (actor: string, opts?: { dropTemplateUnits?: boolean }) => {
        try {
          logic.roster.disband(actor, Date.now(), opts)
          return { ok: true, value: null }
        } catch (error) {
          if (error instanceof RoomRefusal) return { ok: false, refusal: error.message }
          throw error
        }
      },
      // The room's own dismiss also hands units home; here it only drops the member.
      dismiss: async (actor: string, userId: string) => {
        try {
          logic.roster.leaving(actor, userId, Date.now())
          logic.forget(userId, Date.now())
          return { ok: true, value: null }
        } catch (error) {
          if (error instanceof RoomRefusal) return { ok: false, refusal: error.message }
          throw error
        }
      },
    } as unknown as GameRoomStub
    games.set(gameId, stub)
    return stub
  }
  /** The Games each account room noted, by Discord id. */
  const noted = new Map<string, Set<string>>()
  const notesOf = (discordId: string) => {
    const known = noted.get(discordId) ?? new Set<string>()
    noted.set(discordId, known)
    return known
  }
  const deps: CallDeps = {
    db,
    game,
    // The Organizer named themself `Org`; the player shows Discord's name.
    account: (discordId: string) =>
      ({
        unit: async () => null,
        profile: async (actor: string) =>
          actor === discordId && actor === ORG.discordId
            ? { displayName: 'Org', avatarUrl: null }
            : null,
        joinedGame: async (gameId: string) => {
          notesOf(discordId).add(gameId)
        },
        leftGame: async (gameId: string) => {
          notesOf(discordId).delete(gameId)
        },
      }) as never,
    bot: undefined,
    newId: () => `id-${++ids}`,
    ...over,
  }
  const call = async (
    name: string,
    args: object,
    who: typeof ORG | null = ORG
  ): Promise<unknown> => {
    const answer = await gameCall(name, args, who, deps)
    // As `serveGameCall` does: a Game made gets its Kith.town side.
    await setUpAfter(deps, who, { name, args, answer })
    if (answer === null || !answer.ok) throw new Error(JSON.stringify(answer))
    return answer.value
  }
  return { db, deps, call, game, notesOf }
}

describe('the Games calls', () => {
  test('games.liveSessions names the caller’s Games with a session running, and no others (r2 I1)', async () => {
    const { call, game } = world()
    const quiet = (await call('games.create', { name: 'Quiet' })) as string
    const live = (await call('games.create', { name: 'Rust Choir' })) as string
    expect(await call('games.liveSessions', {})).toEqual([])
    await game(live).act(ORG.discordId, 'session.start', {} as never)
    // Its creator is its Mediator: their door is Mediate.
    expect(await call('games.liveSessions', {})).toEqual([
      { gameId: live, name: 'Rust Choir', startedAt: expect.any(Number), mediator: true },
    ])
    // Somebody who is in neither Game hears of none.
    expect(await call('games.liveSessions', {}, PLAYER)).toEqual([])
    // Whose door it is (r3 H3): a player's one pilot there is their seat; a Mediator's is Mediate.
    const code = (await call('invites.link', { gameId: live })) as string
    await call('invites.redeem', { code }, PLAYER)
    await game(live).act(PLAYER.discordId, 'createUnit', {
      id: 'p1',
      kind: 'pilot',
      body: pilotFixture({ id: 'p1', name: 'Brick' }),
    } as never)
    expect(await call('games.liveSessions', {}, PLAYER)).toEqual([
      { gameId: live, name: 'Rust Choir', startedAt: expect.any(Number), pilotId: 'p1' },
    ])
    expect(quiet).not.toBe(live)
  })

  test('a new Game is listed, its invite joins a player, and its roster names them', async () => {
    const { call, deps, game } = world()
    const gameId = (await call('games.create', { name: ' Tenacity ' })) as string
    expect(await call('games.listMine', {})).toEqual([
      expect.objectContaining({ _id: gameId, name: 'Tenacity', memberCount: 1 }),
    ])
    const code = (await call('invites.link', { gameId })) as string
    expect(await invitePreview(deps.db, code.toLowerCase())).toEqual({
      gameName: 'Tenacity',
      mediatedBy: 'Org',
    })
    expect(await call('invites.redeem', { code }, PLAYER)).toEqual({ kind: 'joined', gameId })
    expect(await call('games.listMine', {}, PLAYER)).toEqual([
      expect.objectContaining({ _id: gameId }),
    ])
    const members = await game(gameId).act('d-org', 'members', undefined as never)
    if (!members.ok) throw new Error(members.refusal)
    expect(members.value.map((m) => [m.userId, m.displayName])).toEqual([
      ['d-org', 'Org'],
      ['d-player', 'Rosa'],
    ])
    // Handed over: the player keeps the Game now, and its creator plays on.
    await call('games.setMediator', { gameId, userId: 'd-player', mediator: true })
    expect(await call('games.get', { gameId }, PLAYER)).toMatchObject({ mediator: true })
    const reset = await gameCall('invites.reset', { gameId }, ORG, deps)
    expect(reset).toEqual({ ok: false, refusal: 'Only the Mediator can do that' })
  })

  test('the Mediator renames and describes a Game; its invite then says so (MD-12)', async () => {
    const { call, deps } = world()
    const gameId = (await call('games.create', { name: 'Tenacity' })) as string
    const code = (await call('invites.link', { gameId })) as string
    await call('invites.redeem', { code }, PLAYER)
    await call('games.update', { gameId, name: 'Rust Coast', description: 'A long haul north.' })
    expect(await call('games.get', { gameId }, PLAYER)).toMatchObject({
      name: 'Rust Coast',
      description: 'A long haul north.',
    })
    expect(await invitePreview(deps.db, code)).toEqual({
      gameName: 'Rust Coast',
      mediatedBy: 'Org',
      description: 'A long haul north.',
    })
    expect(await gameCall('games.update', { gameId, name: 'Mine' }, PLAYER, deps)).toEqual({
      ok: false,
      refusal: 'Only the Mediator can do that',
    })
  })

  test('the plan is kept for the table runner and refused to a player (MD-14)', async () => {
    const { call, deps } = world()
    const gameId = (await call('games.create', { name: 'Tenacity' })) as string
    const code = (await call('invites.link', { gameId })) as string
    await call('invites.redeem', { code }, PLAYER)
    const plan = {
      schemaVersion: 1,
      notes: 'Glass Wastes',
      sessions: [{ id: 's1', date: '2026-12-01', note: 'Ambush' }],
    }
    await call('plan.set', { gameId, plan })
    expect(await call('plan.get', { gameId })).toEqual(plan)
    expect((await gameCall('plan.get', { gameId }, PLAYER, deps))?.ok).toBe(false)
    // A member who never ran the table has no notes of their own to read back (MD4-17).
    expect(await gameCall('plan.mine', { gameId }, PLAYER, deps)).toEqual({ ok: true, value: null })
    expect(await call('plan.mine', { gameId })).toEqual({
      notes: 'Glass Wastes',
      sessions: [{ date: '2026-12-01', note: 'Ambush' }],
    })
    // What is not a plan is refused before it reaches the room.
    expect(await gameCall('plan.set', { gameId, plan: { notes: 1 } }, ORG, deps)).toEqual({
      ok: false,
      refusal: 'Not what that call takes',
    })
  })

  test('a Game’s creator is its Mediator, its GM, as the Game starts', async () => {
    const { call } = world()
    const mine = (await call('games.create', { name: 'Tenacity' })) as string
    expect(await call('games.get', { gameId: mine })).toMatchObject({
      mediator: true,
      tableRunner: true,
    })
  })

  test('a roster’s names are read from each account, never from the Game', async () => {
    const { call, db } = world()
    const gameId = (await call('games.create', { name: 'Eldridge' })) as string
    await call(
      'invites.redeem',
      { code: (await call('invites.link', { gameId })) as string },
      PLAYER
    )
    // A profile name outranks Discord's; Discord's is read as it is now.
    expect(await call('games.names', { gameId }, PLAYER)).toEqual({
      'd-org': 'Org',
      'd-player': 'Rosa',
    })
    await db.prepare("update accounts set name = 'Rosa B' where discord_id = 'd-player'").run()
    expect(await call('games.names', { gameId })).toEqual({ 'd-org': 'Org', 'd-player': 'Rosa B' })
    // Someone outside the Game reads nothing.
    const outsider = { discordId: 'd-out', accountId: 'a-out' }
    expect(await call('games.names', { gameId }, outsider)).toEqual({})
  })

  test('each account room notes the Games its player starts or joins, and not a refused start', async () => {
    const { call, deps, notesOf } = world()
    const gameId = (await call('games.create', { name: 'Tenacity' })) as string
    const fromTemplate = (await call('templates.createGame', {
      templateId: 'starter-set',
    })) as string
    await call('invites.redeem', { code: await call('invites.link', { gameId }) }, PLAYER)
    expect(await gameCall('games.create', { name: ' ' }, ORG, deps)).toMatchObject({ ok: false })
    expect([...notesOf(ORG.discordId)]).toEqual([gameId, fromTemplate])
    expect([...notesOf(PLAYER.discordId)]).toEqual([gameId])
  })

  test('a Game from the Starter Set lists its crew unassigned, aboard its crawler', async () => {
    const w = world()
    const templates = (await w.call('templates.list', {}, null)) as { id: string }[]
    const gameId = (await w.call('templates.createGame', {
      templateId: templates[0]?.id,
    })) as string
    const listed = await listing(w, gameId)
    expect(listed.pilots).toHaveLength(6)
    expect(listed.pilots.every((p) => p.ownerId === null)).toBe(true)
    expect(listed.primaryCrawlerId).toBe(listed.crawlers[0]?._id as string)
    expect(listed.softLinks.filter((l) => l.type === 'pilot-to-crawler')).toHaveLength(6)
    expect(await listing(w, gameId, PLAYER.discordId)).toMatchObject({ pilots: [] })
  })

  test('signed out, only the preview and the templates answer; an unknown call is none', async () => {
    const { deps } = world()
    expect(await gameCall('games.listMine', {}, null, deps)).toEqual({
      ok: false,
      refusal: 'Sign in first',
    })
    expect(await gameCall('games.nope', {}, ORG, deps)).toBeNull()
    expect(await gameCall('invites.redeem', { code: 'NOPE' }, ORG, deps)).toEqual({
      ok: false,
      refusal: 'That invite link is not valid',
    })
  })

  test('args a call does not take are refused before any room hears them', async () => {
    const { deps } = world()
    const refused = { ok: false as const, refusal: 'Not what that call takes' }
    expect(await gameCall('invites.redeem', { code: 7 }, ORG, deps)).toEqual(refused)
    expect(await gameCall('games.create', { name: ['Tenacity'] }, ORG, deps)).toEqual(refused)
    expect(await gameCall('games.get', null, ORG, deps)).toEqual(refused)
    expect(await gameCall('games.create', { name: 'x'.repeat(81) }, ORG, deps)).toEqual({
      ok: false,
      refusal: 'A Game’s name is at most 80 characters',
    })
  })
})

/** What the Game's room shows `actor` of its units, links and primary crawler, as its snapshot carries them. */
async function listing(w: ReturnType<typeof world>, gameId: string, actor = 'd-org') {
  const room = w.game(gameId)
  const [units, links, read] = await Promise.all(
    (['units', 'links', 'read'] as const).map((name) => room.act(actor, name, undefined as never))
  )
  const value = <T>(answer: unknown) => (answer as { ok: boolean; value: T }).value
  const listed =
    value<{ id: string; kind: string; ownerId: string | null; body: Record<string, unknown> }[]>(
      units
    ) ?? []
  return {
    pilots: listed
      .filter((u) => u.kind === 'pilot')
      .map((u) => ({ _id: u.id, ownerId: u.ownerId, body: u.body })),
    crawlers: listed.filter((u) => u.kind === 'crawler').map((u) => ({ _id: u.id })),
    softLinks: value<{ type: string }[]>(links) ?? [],
    primaryCrawlerId: value<{ primaryCrawlerId: string | null } | null>(read)?.primaryCrawlerId,
  }
}

/** A Starter Set Game the Organiser runs, with the player joined. */
async function starterGame(w: ReturnType<typeof world>) {
  const gameId = (await w.call('templates.createGame', { templateId: 'starter-set' })) as string
  await w.call('invites.redeem', { code: await w.call('invites.link', { gameId }) }, PLAYER)
  return { gameId, listed: await listing(w, gameId) }
}

describe('who holds what in a Game', () => {
  test('assign, reassign, unassign and remove a unit; the primary crawler; ending the Game', async () => {
    const w = world()
    const { gameId, listed } = await starterGame(w)
    const [pilot, other] = listed.pilots
    const crawler = listed.crawlers[0]?._id as string
    const ownerOf = async (id: string | undefined) =>
      (await listing(w, gameId)).pilots.find((p) => p._id === id)?.ownerId
    await w.call('ownership.assign', { gameId, entityId: pilot?._id })
    expect(await ownerOf(pilot?._id)).toBe('d-org')
    await w.call('ownership.unassign', { gameId, entityId: pilot?._id })
    expect(await ownerOf(pilot?._id)).toBeNull()
    await w.call('ownership.assign', { gameId, entityId: other?._id, userId: 'd-player' })
    expect(await ownerOf(other?._id)).toBe('d-player')
    await w.call('ownership.assign', { gameId, entityId: pilot?._id })
    expect(await w.call('entities.remove', { gameId, entityId: pilot?._id })).toBeNull()
    expect(await ownerOf(pilot?._id)).toBeUndefined()
    expect(await w.call('games.setPrimaryCrawler', { gameId, crawlerId: crawler })).toBeNull()
    expect(await w.call('entities.removeCrawler', { gameId, crawlerId: crawler })).toBeNull()
    expect(await listing(w, gameId)).toMatchObject({ crawlers: [] })
    expect(await w.call('invites.reset', { gameId })).toEqual(expect.any(String))
    expect(await gameCall('games.destroy', { gameId }, PLAYER, w.deps)).toEqual({
      ok: false,
      refusal: expect.any(String),
    })
    expect(await w.call('games.destroy', { gameId })).toBeNull()
  })
})

describe('where a unit is, and a move between rooms', () => {
  const shelf = (calls: string[], accept: () => void = () => {}) => ({
    unit: async (_actor: string, id: string) => (id === 'shelf-1' ? { id, kind: 'pilot' } : null),
    profile: async () => null,
    joinedGame: async () => {},
    leftGame: async () => {},
    offer: async () => {
      calls.push('offer')
      return { unitId: 'shelf-1' }
    },
    accept: async () => {
      calls.push('accept')
      accept()
    },
    release: async () => {
      calls.push('release')
    },
    cancel: async () => {
      calls.push('cancel')
    },
    refuseLease: async () => {
      calls.push('refuseLease')
      return 'refused'
    },
  })

  test('a unit on the shelf, in a Game, or nowhere the player can see', async () => {
    const w = world({ account: () => shelf([]) as never })
    const { gameId, listed } = await starterGame(w)
    const pilot = listed.pilots[0]?._id as string
    const crawler = listed.crawlers[0]?._id as string
    expect(await w.call('entities.locate', { kind: 'pilot', id: 'shelf-1' })).toEqual({
      id: 'shelf-1',
      gameId: null,
      mayEdit: true,
    })
    expect(await w.call('entities.locate', { kind: 'pilot', id: pilot })).toEqual({
      id: pilot,
      gameId,
      mayEdit: false,
    })
    expect(await w.call('entities.locate', { kind: 'crawler', id: crawler })).toMatchObject({
      mayEdit: true,
    })
    expect(await w.call('entities.locate', { kind: 'crawler', id: crawler }, PLAYER)).toMatchObject(
      { mayEdit: false }
    )
    expect(await w.call('entities.locate', { kind: 'mech', id: 'shelf-1' })).toBeNull()
  })

  test('a move is one handoff; to where it already is, nothing', async () => {
    const calls: string[] = []
    const base = world()
    const w = world({
      account: () => shelf(calls) as never,
      game: (id) => ({ ...base.game(id), ...shelf(calls) }) as never,
    })
    const move = (gameId: string | null, appId = 'shelf-1') =>
      gameCall('entities.move', { kind: 'pilot', appId, gameId }, ORG, w.deps)
    expect(await move(null, 'gone')).toEqual({
      ok: false,
      refusal: 'That build could not be found',
    })
    expect(await move(null)).toEqual({ ok: true, value: null })
    expect(calls).toEqual([])
    expect(await move('g-1')).toEqual({ ok: true, value: null })
    expect(calls).toEqual(['offer', 'accept', 'release'])
  })

  test('a refusal across the handoff keeps its words; a defect stays one', async () => {
    let failure = new Error('A crewmate holds that')
    failure.name = 'RoomRefusal'
    const calls: string[] = []
    const base = world()
    const w = world({
      account: () => shelf(calls) as never,
      game: (id) =>
        ({
          ...base.game(id),
          ...shelf(calls, () => {
            throw failure
          }),
        }) as never,
    })
    const move = () =>
      gameCall('entities.move', { kind: 'pilot', appId: 'shelf-1', gameId: 'g-1' }, ORG, w.deps)
    expect(await move()).toEqual({ ok: false, refusal: 'A crewmate holds that' })
    expect(calls).toEqual(['offer', 'accept', 'refuseLease', 'cancel'])
    failure = new Error('disk full')
    await expect(move()).rejects.toThrow('disk full')
  })
})

describe("Discord's channels", () => {
  const bind = (w: ReturnType<typeof world>, channelId: string, gameId: string | null) =>
    w.db.sqlite
      .query(
        'insert into channel_bindings (channel_id, game_id, bound_by, channel_name, bound_at) values (?1, ?2, ?3, ?4, 5)'
      )
      .run(channelId, gameId, 'd-org', `#${channelId}`)
  const roll = { tableName: 'Core Mechanic', rolls: [17] }

  test('the player’s bindings, solo and per Game, and the current one', async () => {
    const w = world()
    const { gameId } = await starterGame(w)
    bind(w, 'c-solo', null)
    bind(w, 'c-game', gameId)
    expect(await w.call('channelBindings.mine', {})).toEqual({
      personal: { channelId: 'c-solo', channelName: '#c-solo', boundAt: 5 },
      games: [
        {
          gameId,
          gameName: expect.any(String),
          // Its creator is its Mediator, who binds its channel (ADR-068 §6).
          mayBind: true,
          binding: { channelId: 'c-game', channelName: '#c-game', boundAt: 5 },
        },
      ],
    })
    expect(await w.call('channelBindings.current', {})).toMatchObject({ channelId: 'c-solo' })
    expect(await w.call('channelBindings.current', { gameId })).toMatchObject({
      channelId: 'c-game',
    })
    expect(await w.call('channelBindings.current', {}, PLAYER)).toBeNull()
    expect(await w.call('channelBindings.current', { gameId: 'g-elsewhere' })).toBeNull()
  })

  test('a Game with no channel bound falls back to the roller’s own', async () => {
    const w = world()
    const { gameId } = await starterGame(w)
    expect(await w.call('channelBindings.current', { gameId })).toBeNull()
    bind(w, 'c-solo', null)
    expect(await w.call('channelBindings.current', { gameId })).toEqual({
      channelId: 'c-solo',
      channelName: '#c-solo',
      boundAt: 5,
      own: true,
    })
    bind(w, 'c-game', gameId)
    expect(await w.call('channelBindings.current', { gameId })).toEqual({
      channelId: 'c-game',
      channelName: '#c-game',
      boundAt: 5,
    })
  })

  test('a roll that cannot be posted', async () => {
    const w = world()
    const { gameId } = await starterGame(w)
    const post = (args: object, who = ORG) =>
      gameCall('channelBindings.postRoll', { roll, ...args }, who, w.deps)
    expect(await post({ gameId: 'g-elsewhere' })).toEqual({
      ok: false,
      refusal: 'Not a member of this Game',
    })
    expect(await post({ gameId })).toEqual({ ok: true, value: { kind: 'unbound' } })
    bind(w, 'c-game', gameId)
    expect(await post({ gameId, roll: { tableName: 'Core Mechanic', rolls: [0] } })).toEqual({
      ok: true,
      value: { kind: 'failed', channelId: 'c-game', message: 'That roll cannot be posted.' },
    })
    expect(await post({ gameId })).toEqual({
      ok: true,
      value: { kind: 'failed', channelId: 'c-game', message: 'Posting to Discord is not set up.' },
    })
  })

  test('the bot posts it as the pilot, or says why not', async () => {
    const sent: { url: string; body: Record<string, unknown> }[] = []
    let reply: () => Promise<Response> = async () => Response.json({ ok: true, messageId: 'm-1' })
    const w = world({
      bot: {
        fetch: (async (url: string, init: RequestInit) => {
          sent.push({ url, body: JSON.parse(init.body as string) })
          return reply()
        }) as never,
      },
    })
    const { gameId, listed } = await starterGame(w)
    const pilot = listed.pilots[0]
    bind(w, 'c-game', gameId)
    bind(w, 'c-solo', null)
    const post = (args: object) =>
      gameCall('channelBindings.postRoll', { roll, ...args }, ORG, w.deps)
    expect(await post({ gameId, pilotId: pilot?._id })).toEqual({
      ok: true,
      value: { kind: 'posted', channelId: 'c-game', messageId: 'm-1' },
    })
    expect(sent[0]?.url).toBe(relayUrl(BOT_RELAY_POST_ROLL_PATH))
    expect(sent[0]?.body).toMatchObject({
      channelId: 'c-game',
      tableName: 'Core Mechanic',
      rolls: [17],
      roller: pilot?.body.callsign ?? pilot?.body.name,
      ownerDiscordId: 'd-org',
    })
    await post({})
    expect(sent[1]?.body).toMatchObject({ channelId: 'c-solo', roller: 'Org' })
    reply = async () => Response.json({ ok: false, message: 'Missing access' }, { status: 403 })
    expect(await post({})).toEqual({
      ok: true,
      value: { kind: 'failed', channelId: 'c-solo', message: 'Missing access' },
    })
    reply = async () => new Response('nope', { status: 502 })
    expect(await post({})).toMatchObject({ value: { message: 'The bot did not answer.' } })
    reply = () => Promise.reject(new Error('down'))
    expect(await post({})).toMatchObject({
      value: { message: 'The bot could not be reached; the post may still arrive.' },
    })
    reply = async () => Response.json({ ok: true, messageId: 'm-2' })
    w.db.sqlite.query('delete from channel_bindings where channel_id = ?1').run('c-game')
    expect(await post({ gameId })).toEqual({
      ok: true,
      value: { kind: 'posted', channelId: 'c-solo', messageId: 'm-2' },
    })
  })
})

/**
 * A Kith gateway in memory (ADR-070): one table, `hollow`, that the Organiser
 * runs, with its Discord channel and one session to come; the player has a
 * seat there. It records each write it was sent.
 */
function fakeKith({ seatedOnKith }: { seatedOnKith?: Set<string> } = {}) {
  const writes: { viewer: string | null; method: string; path: string; body: unknown }[] = []
  const entry = {
    sessionId: 's-1',
    title: 'Session 4',
    startsAt: 1_800_000_000,
    tally: { in: 1, maybe: 0, out: 0 },
    canAnswer: true,
    myIntent: null as string | null,
  }
  /** The player's seat, with what they wrote about their character on Kith. */
  const seat = {
    name: null as string | null,
    sheetUrl: null as string | null,
    description: 'Owes the Union' as string | null,
  }
  const binding = {
    fetch: async (request: Request) => {
      const viewer = request.headers.get('kith-viewer')
      const path = new URL(request.url).pathname.replace(/^\/v1/, '')
      if (request.method !== 'GET') {
        const body = (await request.json()) as { intent?: string }
        writes.push({ viewer, method: request.method, path, body })
        // A Game made here: Kith keeps a table for it (`hollow`, as if made for it).
        if (path === '/site-campaigns')
          return Response.json({ campaignId: 'hollow' }, { status: 201 })
        if (path === '/sessions/s-1/rsvp') entry.myIntent = body.intent ?? null
        if (path === '/homes/hollow/character') Object.assign(seat, body)
        if (path === '/campaigns/hollow/seat' && viewer !== null) seatedOnKith?.add(viewer)
        return Response.json({ ok: true })
      }
      // With `seatedOnKith`, a members-only table: shown to its seats and whoever runs it.
      if (
        seatedOnKith !== undefined &&
        path.startsWith('/campaigns/hollow') &&
        viewer !== ORG.discordId &&
        (viewer === null || !seatedOnKith.has(viewer))
      )
        return Response.json({ error: { code: 'not_found', message: 'No.' } }, { status: 404 })
      if (path === '/campaigns/hollow')
        return Response.json({
          id: 'hollow',
          listing: {
            name: 'The Hollow Crown',
            channelUrl: 'https://discord.com/channels/111111111111111111/222222222222222222',
          },
          member: viewer === PLAYER.discordId,
          canEdit: viewer === ORG.discordId,
        })
      if (path === '/campaigns/hollow/roster')
        return Response.json({
          roster: [
            {
              person: null,
              character: null,
              sheetUrl: null,
              description: null,
              mine: viewer === ORG.discordId,
              role: 'gm',
              state: 'in',
            },
            {
              person: null,
              character: seat.name,
              sheetUrl: seat.sheetUrl,
              description: seat.description,
              mine: viewer === PLAYER.discordId,
              role: 'player',
              state: 'in',
            },
          ],
        })
      if (path === '/campaigns/hollow/sessions')
        return Response.json({ upcoming: [entry], past: [] })
      return Response.json({ error: { code: 'not_found', message: 'No.' } }, { status: 404 })
    },
  }
  return { binding, writes }
}

/** The bot, saying the Organiser can see the Kith table's channel and one other. */
const KITH_BOT = {
  fetch: async () =>
    Response.json({
      servers: [
        {
          guildId: '111111111111111111',
          name: 'Union Hall',
          channels: [
            {
              channelId: '222222222222222222',
              name: 'hollow',
              categoryId: 'cat',
              categoryName: 'Games',
            },
            { channelId: 'c-war', name: 'war-room', categoryId: null, categoryName: null },
            { channelId: 'c-cat', name: 'other', categoryId: 'cat', categoryName: 'Games' },
          ],
        },
      ],
    }),
}

/** A Game its Mediator took off Kith.town before that was retired: its link gone, its row kept. */
async function takenOffBefore(db: CallDeps['db'], gameId: string) {
  await db.batch([
    db.prepare('delete from kith_links where game_id = ?1').bind(gameId),
    db.prepare('insert into kith_unlinked (game_id, unlinked_at) values (?1, 1)').bind(gameId),
  ])
}

describe('a Game run on Kith (ADR-070)', () => {
  const bot = KITH_BOT

  async function linkedWorld() {
    const kith = fakeKith()
    const w = world({ kith: kith.binding, bot: bot as never })
    const gameId = (await w.call('games.create', { name: 'Tenacity', mediator: true })) as string
    const code = (await w.call('invites.link', { gameId })) as string
    await w.call('invites.redeem', { code }, PLAYER)
    return { ...w, kith, gameId }
  }

  test('the Mediator links a table they run; its channel becomes the Game’s', async () => {
    const { call, deps, gameId } = await linkedWorld()
    expect(await call('kith.table', { gameId })).toEqual({ campaignId: null, table: null })
    const linked = (await call('kith.link', {
      gameId,
      link: 'https://kith.town/table/campaign/hollow',
    })) as { campaignId: string; table: { name: string; runs: boolean } }
    expect(linked).toMatchObject({
      campaignId: 'hollow',
      table: { name: 'The Hollow Crown', runs: true },
    })
    expect(await call('channelBindings.current', { gameId })).toMatchObject({
      channelId: '222222222222222222',
    })
    // The player reads it too, but may not relink it.
    expect(await call('kith.table', { gameId }, PLAYER)).toMatchObject({ campaignId: 'hollow' })
    expect(await gameCall('kith.link', { gameId, link: null }, PLAYER, deps)).toEqual({
      ok: false,
      refusal: 'Only the Game’s Mediator can link it to Kith.',
    })
    // A blank link alone (an older page's Unlink) only unlinks: Kith may link it again.
    await call('kith.link', { gameId, link: '' })
    expect(await call('kith.table', { gameId })).toEqual({ campaignId: null, table: null })
    await call('kith.link', { gameId, link: 'hollow' })
    expect(await call('kith.table', { gameId })).toMatchObject({ campaignId: 'hollow' })
  })

  test('a player Kith.town has not seated yet is seated there as they open the Game', async () => {
    // Joined before a seat here was a seat on Kith.town: the table is hidden from them there.
    const RILEY = { discordId: '333333333333333333', accountId: 'a-riley' }
    const seatedOnKith = new Set<string>()
    const kith = fakeKith({ seatedOnKith })
    const w = world({ kith: kith.binding, bot: KITH_BOT as never })
    const gameId = (await w.call('games.create', { name: 'Tenacity', mediator: true })) as string
    const code = (await w.call('invites.link', { gameId })) as string
    await w.call('invites.redeem', { code }, RILEY)
    await w.call('kith.link', { gameId, link: 'hollow' })
    expect(seatedOnKith.has(RILEY.discordId)).toBe(false)
    // The Mediator sees the section, and so does the player, seated on Kith.town on the way.
    expect(await w.call('kith.table', { gameId })).toMatchObject({ table: { runs: true } })
    expect(await w.call('kith.table', { gameId }, RILEY)).toMatchObject({
      campaignId: 'hollow',
      table: { name: 'The Hollow Crown', runs: false },
    })
    expect(kith.writes.filter((x) => x.path === '/campaigns/hollow/seat')).toEqual([
      { viewer: RILEY.discordId, method: 'PUT', path: '/campaigns/hollow/seat', body: {} },
    ])
    // Seated once: the next read asks nothing more.
    await w.call('kith.table', { gameId }, RILEY)
    expect(kith.writes.filter((x) => x.path === '/campaigns/hollow/seat')).toHaveLength(1)
    // They leave the table on Kith.town (their record there stays): opening the Game never
    // seats them there again; only leaving the Game and joining it again would.
    seatedOnKith.delete(RILEY.discordId)
    expect(await w.call('kith.table', { gameId }, RILEY)).toMatchObject({ table: null })
    expect(kith.writes.filter((x) => x.path === '/campaigns/hollow/seat')).toHaveLength(1)
  })

  test('Kith.town away seats nobody: the player’s read waits on one call, not two', async () => {
    const RILEY = { discordId: '333333333333333333', accountId: 'a-riley' }
    const kith = fakeKith({ seatedOnKith: new Set() })
    let up = true
    const whileAway: string[] = []
    const w = world({
      kith: {
        fetch: (request: Request) => {
          if (up) return kith.binding.fetch(request)
          whileAway.push(`${request.method} ${new URL(request.url).pathname}`)
          return Promise.resolve(new Response('Bad gateway', { status: 502 }))
        },
      } as never,
      bot: KITH_BOT as never,
    })
    const gameId = (await w.call('games.create', { name: 'Tenacity', mediator: true })) as string
    const code = (await w.call('invites.link', { gameId })) as string
    await w.call('invites.redeem', { code }, RILEY)
    await w.call('kith.link', { gameId, link: 'hollow' })
    up = false
    expect(await w.call('kith.table', { gameId }, RILEY)).toEqual({
      campaignId: 'hollow',
      table: null,
    })
    expect(whileAway.filter((x) => x.startsWith('PUT'))).toEqual([])
    // Back: the seat Kith never answered is asked again.
    up = true
    expect(await w.call('kith.table', { gameId }, RILEY)).toMatchObject({
      table: { name: 'The Hollow Crown' },
    })
  })

  test('the Mediator hides the Kith.town section for everyone and shows it again; a player may not', async () => {
    const { call, deps, game, gameId, kith } = await linkedWorld()
    await call('kith.link', { gameId, link: 'hollow' })
    expect(await gameCall('kith.hide', { gameId, hidden: true }, PLAYER, deps)).toEqual({
      ok: false,
      refusal: 'Only the Game’s Mediator can hide or show its Kith.town section.',
    })
    expect(await call('kith.hide', { gameId, hidden: true })).toEqual({
      campaignId: 'hollow',
      table: null,
      hidden: true,
    })
    // Still run on Kith.town: only the section is hidden, for the player too, whose pilot
    // still goes on their seat there.
    await game(gameId).act(PLAYER.discordId, 'createUnit', {
      id: 'p1',
      kind: 'pilot',
      body: pilotFixture({ id: 'p1', name: 'Brick' }),
    } as never)
    expect(await call('kith.table', { gameId }, PLAYER)).toEqual({
      campaignId: 'hollow',
      table: null,
      hidden: true,
    })
    expect(kith.writes.filter((w) => w.path === '/homes/hollow/character')).toHaveLength(1)
    expect(await call('kith.hide', { gameId, hidden: false })).toMatchObject({
      campaignId: 'hollow',
      table: { name: 'The Hollow Crown' },
    })
    expect(await call('kith.table', { gameId }, PLAYER)).toMatchObject({
      table: { name: 'The Hollow Crown' },
    })
  })

  test('the Mediator hides the section before Kith.town has linked the Game', async () => {
    const { call, gameId } = await linkedWorld()
    expect(await call('kith.hide', { gameId, hidden: true })).toEqual({
      campaignId: null,
      table: null,
      hidden: true,
    })
    expect(await call('kith.hide', { gameId, hidden: false })).toEqual({
      campaignId: null,
      table: null,
    })
  })

  test('a channel the Mediator picked by hand stays the Game’s', async () => {
    const { call, gameId } = await linkedWorld()
    await call('channelBindings.bindPicked', { gameId, channelId: 'c-war' })
    await call('kith.link', { gameId, link: 'hollow' })
    await call('kith.table', { gameId })
    expect(await call('channelBindings.current', { gameId })).toMatchObject({ channelId: 'c-war' })
  })

  test('linking the same table again leaves an unbound channel unbound', async () => {
    const { call, deps, gameId } = await linkedWorld()
    await call('kith.link', { gameId, link: 'hollow' })
    await deps.db.prepare('delete from channel_bindings where game_id = ?1').bind(gameId).run()
    await call('kith.link', { gameId, link: 'https://kith.town/table/campaign/hollow' })
    expect(await call('channelBindings.current', { gameId })).toBeNull()
  })

  test('a category another Game holds stays that Game’s', async () => {
    const { call, gameId } = await linkedWorld()
    const other = (await call('games.create', { name: 'Other', mediator: true })) as string
    await call('channelBindings.bindPicked', { gameId: other, channelId: 'c-cat' })
    await call('kith.link', { gameId, link: 'hollow' })
    expect(await call('channelBindings.current', { gameId: other })).toMatchObject({
      channelId: 'c-cat',
    })
    expect(await call('channelBindings.current', { gameId })).toBeNull()
  })

  test('a channel the bot says the Mediator cannot see is not bound', async () => {
    const kith = fakeKith()
    const w = world({ kith: kith.binding })
    const gameId = (await w.call('games.create', { name: 'Tenacity', mediator: true })) as string
    await w.call('kith.link', { gameId, link: 'hollow' })
    expect(await w.call('channelBindings.current', { gameId })).toBeNull()
  })

  test('refuses a table the Mediator does not run, and an address that is not Kith’s', async () => {
    const { deps, gameId } = await linkedWorld()
    await gameCall(
      'games.setMediator',
      { gameId, userId: PLAYER.discordId, mediator: true },
      ORG,
      deps
    )
    expect(await gameCall('kith.link', { gameId, link: 'hollow' }, PLAYER, deps)).toEqual({
      ok: false,
      refusal: 'Only someone who runs that table on Kith.town can link this Game to it.',
    })
    expect(
      await gameCall('kith.link', { gameId, link: 'https://example.com/x' }, PLAYER, deps)
    ).toMatchObject({ ok: false, refusal: expect.stringContaining('not a Kith.town table') })
  })

  test('a seated player answers the next session, and their pilot goes on their seat once', async () => {
    const { call, game, gameId, kith } = await linkedWorld()
    await call('kith.link', { gameId, link: 'hollow' })
    await game(gameId).act(PLAYER.discordId, 'createUnit', {
      id: 'p1',
      kind: 'pilot',
      body: pilotFixture({ id: 'p1', name: 'Brick' }),
    } as never)
    await call('kith.character', { gameId }, PLAYER)
    await call('kith.character', { gameId }, PLAYER)
    const seats = kith.writes.filter((w) => w.path === '/homes/hollow/character')
    // Unshared, the seat gets the name and no sheet, keeping what was written on Kith; and only
    // once while it stays so.
    expect(seats).toEqual([
      {
        viewer: PLAYER.discordId,
        method: 'PUT',
        path: '/homes/hollow/character',
        body: { name: 'Brick', sheetUrl: null, description: 'Owes the Union' },
      },
    ])
    const answered = (await call(
      'kith.answer',
      { gameId, sessionId: 's-1', intent: 'maybe' },
      PLAYER
    )) as { table: { next: { myIntent: string } } }
    expect(answered.table.next.myIntent).toBe('maybe')
    expect(
      (
        await gameCall(
          'kith.answer',
          { gameId, sessionId: 's-9', intent: 'in' },
          PLAYER,
          world().deps
        )
      )?.ok
    ).toBe(false)
  })

  test('a Game made here asks Kith.town for its side at once, as its Mediator', async () => {
    const { kith, gameId } = await linkedWorld()
    expect(kith.writes.filter((w) => w.path === '/site-campaigns')).toEqual([
      {
        viewer: ORG.discordId,
        method: 'POST',
        path: '/site-campaigns',
        body: { siteCampaignId: gameId, name: 'Tenacity' },
      },
    ])
  })

  test('Kith.town away, a Game is made all the same', async () => {
    const w = world({ kith: { fetch: async () => Promise.reject(new Error('away')) } as never })
    // The setup (and its one retry) runs after the answer; the Game is already made.
    const deps = { ...w.deps, waitUntil: () => undefined }
    const made = await gameCall('games.create', { name: 'Alone' }, ORG, deps)
    await setUpAfter(deps, ORG, { name: 'games.create', args: { name: 'Alone' }, answer: made })
    expect(made).toMatchObject({ ok: true })
    const gameId = (made as { value: string }).value
    expect(await w.call('kith.table', { gameId })).toEqual({ campaignId: null, table: null })
  })

  test('a new Game asks Kith after its answer where the Worker can', async () => {
    const kith = fakeKith()
    const deferred: Promise<unknown>[] = []
    const w = world({ kith: kith.binding })
    const deps = { ...w.deps, waitUntil: (work: Promise<unknown>) => void deferred.push(work) }
    const gameId = await gameCall('games.create', { name: 'Later' }, ORG, deps)
    await setUpAfter(deps, ORG, { name: 'games.create', args: { name: 'Later' }, answer: gameId })
    expect(gameId).toMatchObject({ ok: true })
    expect(deferred).toHaveLength(1)
    await Promise.all(deferred)
    expect(kith.writes.filter((x) => x.path === '/site-campaigns')).toHaveLength(1)
  })

  test('a Mediator can no longer take a Game off Kith.town, only hide its section', async () => {
    const { call, deps, gameId } = await linkedWorld()
    await call('kith.link', { gameId, link: 'hollow' })
    expect(await gameCall('kith.link', { gameId, link: null, off: true }, ORG, deps)).toEqual({
      ok: false,
      refusal:
        'A Game can’t be taken off Kith.town, which keeps every campaign. Its Mediator can hide its Kith.town section instead.',
    })
    expect(await call('kith.table', { gameId })).toMatchObject({ campaignId: 'hollow' })
  })

  test('a Game taken off Kith.town stays off: Kith adopting it later is refused', async () => {
    const { call, deps, gameId } = await linkedWorld()
    await call('kith.link', { gameId, link: 'hollow' })
    await takenOffBefore(deps.db, gameId)
    await expect(
      adopt(
        { discordId: '111111111111111111', gameId, kithCampaignId: 'hollow' } as never,
        { ...deps, sql: d1Sql(deps.db as never) } as never
      )
    ).rejects.toThrow('took that Game off Kith.town')
    expect(await call('kith.table', { gameId })).toEqual({
      campaignId: null,
      table: null,
      off: true,
    })
  })

  test('a Game taken off Kith.town is not linked again by hand', async () => {
    const { call, deps, gameId } = await linkedWorld()
    await takenOffBefore(deps.db, gameId)
    expect(await gameCall('kith.link', { gameId, link: 'hollow' }, ORG, deps as never)).toEqual({
      ok: false,
      refusal: 'Its Mediator took this Game off Kith.town for good.',
    })
    expect(await call('kith.table', { gameId })).toMatchObject({ off: true })
  })

  test('a Game taken off before Kith linked it stays off too', async () => {
    const { call, deps, gameId } = await linkedWorld()
    expect(await call('kith.table', { gameId })).toEqual({ campaignId: null, table: null })
    await takenOffBefore(deps.db, gameId)
    expect(await call('kith.table', { gameId })).toMatchObject({ off: true })
    await expect(
      adopt(
        { discordId: '111111111111111111', gameId, kithCampaignId: 'hollow' } as never,
        { ...deps, sql: d1Sql(deps.db as never) } as never
      )
    ).rejects.toThrow('took that Game off Kith.town')
  })

  test('without the binding the Game reads as linked, with no table to show', async () => {
    const w = world()
    const gameId = (await w.call('games.create', { name: 'Quiet', mediator: true })) as string
    await w.deps.db.prepare("insert into kith_links values (?1, 'hollow', 1)").bind(gameId).run()
    expect(await w.call('kith.table', { gameId })).toEqual({ campaignId: 'hollow', table: null })
  })
})

describe('a Kith table made here too (ADR-070 §6)', () => {
  const INPUT: ProvisionInput = {
    discordId: '111111111111111111',
    aliases: [],
    name: 'Morgan',
    avatarUrl: null,
    aliases: [],
    kithCampaignId: 'hollow-crown',
    campaignName: 'The Hollow Crown',
  }
  const kithWorld = () => {
    const w = world()
    const deps = { ...w.deps, sql: d1Sql(w.db as never) }
    return { ...w, deps }
  }

  test('never asks Kith back for a side of a Game Kith itself asked for', async () => {
    const kith = fakeKith()
    const w = world({ kith: kith.binding })
    await provision(INPUT, { ...w.deps, sql: d1Sql(w.db as never) }, 5000)
    expect(kith.writes.filter((x) => x.path === '/site-campaigns')).toEqual([])
  })

  test('makes the Mediator an account, a Game named for the Kith table they mediate, linked to it', async () => {
    const { db, deps } = kithWorld()
    const made = await provision(INPUT, deps, 5000)
    expect(made.url).toBe(`https://salvageunion.io/campaigns/${made.gameId}`)
    const account = await db
      .prepare('select name from accounts where discord_id = ?1')
      .bind(INPUT.discordId)
      .first<{ name: string }>()
    expect(account?.name).toBe('Morgan')
    const member = await db
      .prepare('select mediator from memberships where game_id = ?1 and discord_id = ?2')
      .bind(made.gameId, INPUT.discordId)
      .first<{ mediator: number }>()
    expect(member).toEqual({ mediator: 1 })
    const game = await db
      .prepare('select name from games where game_id = ?1')
      .bind(made.gameId)
      .first<{ name: string }>()
    expect(game?.name).toBe('The Hollow Crown')
    const link = await db
      .prepare('select kith_campaign_id from kith_links where game_id = ?1')
      .bind(made.gameId)
      .first<{ kith_campaign_id: string }>()
    expect(link?.kith_campaign_id).toBe('hollow-crown')
  })

  test('answers the same Game when asked twice, or twice at once', async () => {
    const { db, deps } = kithWorld()
    const [a, b] = await Promise.all([provision(INPUT, deps), provision(INPUT, deps)])
    expect(a).toEqual(b)
    expect(await provision(INPUT, deps)).toEqual(a)
    const links = await db.prepare('select count(*) as n from kith_links').first<{ n: number }>()
    expect(links?.n).toBe(1)
  })

  test('asked again after its Mediator took it off Kith.town, the Game stays off and Kith hears so', async () => {
    const { db, deps } = kithWorld()
    const made = await provision(INPUT, deps)
    await db.batch([
      db.prepare('delete from kith_links where game_id = ?1').bind(made.gameId),
      db
        .prepare('insert into kith_unlinked (game_id, unlinked_at) values (?1, 1)')
        .bind(made.gameId),
    ])
    await expect(provision(INPUT, deps)).rejects.toThrow('took that Game off Kith.town')
    const links = await db.prepare('select count(*) as n from kith_links').first<{ n: number }>()
    expect(links?.n).toBe(0)
  })

  test('another person’s Game on the same Kith table is not theirs', async () => {
    const { db, deps } = kithWorld()
    const theirs = await provision({ ...INPUT, discordId: '222222222222222222' }, deps)
    const mine = await provision(INPUT, deps)
    expect(mine.gameId).not.toBe(theirs.gameId)
    const links = await db.prepare('select count(*) as n from kith_links').first<{ n: number }>()
    expect(links?.n).toBe(2)
  })

  test('answers a Game they linked themselves as its Organiser, but not one they only play in', async () => {
    const { db, deps, call } = kithWorld()
    const me = { discordId: INPUT.discordId, accountId: 'a-me' }
    const link = (gameId: string, kith: string) =>
      db
        .prepare('insert into kith_links (game_id, kith_campaign_id, linked_at) values (?1, ?2, 1)')
        .bind(gameId, kith)
        .run()
    const own = (await call('games.create', { name: 'Own' }, me)) as string
    await link(own, INPUT.kithCampaignId)
    expect((await provision(INPUT, deps)).gameId).toBe(own)

    const theirs = (await call('games.create', { name: 'Theirs' })) as string
    await link(theirs, 'their-table')
    await db
      .prepare(
        'insert into memberships (game_id, discord_id, mediator, organizer) values (?1, ?2, 0, 0)'
      )
      .bind(theirs, INPUT.discordId)
      .run()
    expect((await provision({ ...INPUT, kithCampaignId: 'their-table' }, deps)).gameId).not.toBe(
      theirs
    )
  })

  test('a call that failed partway, asked again, makes the same Game', async () => {
    const { db, deps } = kithWorld()
    let fail = true
    const flaky = {
      ...deps,
      game: (gameId: string) => {
        const room = deps.game(gameId)
        return {
          ...room,
          republish: async () => {
            if (fail) {
              fail = false
              throw new Error('room away')
            }
            return room.republish()
          },
        } as unknown as GameRoomStub
      },
    }
    await expect(provision(INPUT, flaky)).rejects.toThrow('room away')
    const made = await provision(INPUT, flaky)
    const chosen = await db
      .prepare('select game_id from kith_provisions')
      .all<{ game_id: string }>()
    expect(chosen.results.map((r) => r.game_id)).toEqual([made.gameId])
    const games = await db.prepare('select count(*) as n from games').first<{ n: number }>()
    expect(games?.n).toBe(1)
  })

  test('a Game ended lets go of its Kith table, and asking again makes a new one', async () => {
    const { db, deps } = kithWorld()
    const first = await provision(INPUT, deps)
    // The room publishes the Game as gone once it has ended.
    await publish(db, `game:${first.gameId}`, { roster: { gameId: first.gameId, game: null } })
    expect((await provision(INPUT, deps)).gameId).not.toBe(first.gameId)
  })

  test('answers a made Game as it stands: unlinked stays unlinked, and Mediator stays handed on', async () => {
    const { db, deps } = kithWorld()
    const made = await provision(INPUT, deps)
    await db.prepare('delete from kith_links where game_id = ?1').bind(made.gameId).run()
    expect(await provision(INPUT, deps)).toEqual(made)
    const link = await db
      .prepare('select 1 from kith_links where game_id = ?1')
      .bind(made.gameId)
      .first()
    expect(link).toBeNull()
  })

  test('a Mediator who left the Game made for them gets a new one', async () => {
    const { db, deps } = kithWorld()
    const made = await provision(INPUT, deps)
    await db
      .prepare('delete from memberships where game_id = ?1 and discord_id = ?2')
      .bind(made.gameId, INPUT.discordId)
      .run()
    expect((await provision(INPUT, deps)).gameId).not.toBe(made.gameId)
  })

  test('binds the Kith table’s channel to the Game it made, as a link by hand does', async () => {
    const kith = fakeKith()
    // The fake Kith knows its runner as the Organiser; here that runner is Kith's caller.
    const binding = {
      fetch: (request: Request) => {
        const headers = new Headers(request.headers)
        if (headers.get('kith-viewer') === INPUT.discordId)
          headers.set('kith-viewer', ORG.discordId)
        return kith.binding.fetch(new Request(request, { headers }))
      },
    }
    const w = world({ kith: binding as never, bot: KITH_BOT as never })
    const deps = { ...w.deps, sql: d1Sql(w.db as never) }
    const made = await provision({ ...INPUT, kithCampaignId: 'hollow' }, deps)
    const bound = await w.db
      .prepare('select channel_id from channel_bindings where game_id = ?1')
      .bind(made.gameId)
      .first<{ channel_id: string }>()
    expect(bound?.channel_id).toBe('222222222222222222')
  })

  test('a call that made the Game but not its link, asked again, links it', async () => {
    const { db, deps } = kithWorld()
    const made = await provision(INPUT, deps)
    await db.prepare('delete from kith_links where game_id = ?1').bind(made.gameId).run()
    await db.prepare('update kith_provisions set linked_at = null').run()
    expect(await provision(INPUT, deps)).toEqual(made)
    const link = await db
      .prepare('select kith_campaign_id from kith_links where game_id = ?1')
      .bind(made.gameId)
      .first<{ kith_campaign_id: string }>()
    expect(link?.kith_campaign_id).toBe('hollow-crown')
  })

  test('a call asked again leaves a Game linked since to another table as it is', async () => {
    const { db, deps } = kithWorld()
    const made = await provision(INPUT, deps)
    await db
      .prepare("update kith_links set kith_campaign_id = 'other-table' where game_id = ?1")
      .bind(made.gameId)
      .run()
    await db.prepare('update kith_provisions set linked_at = null').run()
    await provision(INPUT, deps)
    const link = await db
      .prepare('select kith_campaign_id from kith_links where game_id = ?1')
      .bind(made.gameId)
      .first<{ kith_campaign_id: string }>()
    expect(link?.kith_campaign_id).toBe('other-table')
  })

  test('a call asked again leaves a Mediator handed on, though its link was never finished', async () => {
    const { db, deps } = kithWorld()
    const made = await provision(INPUT, deps)
    await db.prepare('update memberships set mediator = 0').run()
    await db.prepare('update kith_provisions set linked_at = null').run()
    expect(await provision(INPUT, deps)).toEqual(made)
    const member = await db
      .prepare('select mediator from memberships where game_id = ?1 and discord_id = ?2')
      .bind(made.gameId, INPUT.discordId)
      .first<{ mediator: number }>()
    expect(member?.mediator).toBe(0)
  })

  test('a Game they linked by hand since a call failed stands in for the one not made', async () => {
    const { db, deps, call } = kithWorld()
    await db
      .prepare(
        "insert into kith_provisions (discord_id, kith_campaign_id, game_id, made_at) values (?1, ?2, 'never-made', 1)"
      )
      .bind(INPUT.discordId, INPUT.kithCampaignId)
      .run()
    const own = (await call(
      'games.create',
      { name: 'Own' },
      {
        discordId: INPUT.discordId,
        accountId: 'a-me',
      }
    )) as string
    await db
      .prepare('insert into kith_links (game_id, kith_campaign_id, linked_at) values (?1, ?2, 1)')
      .bind(own, INPUT.kithCampaignId)
      .run()
    expect((await provision(INPUT, deps)).gameId).toBe(own)
    const rows = await db
      .prepare('select count(*) as n from kith_provisions')
      .first<{ n: number }>()
    expect(rows?.n).toBe(0)
  })

  test('keeps no avatar that is not their Discord avatar', async () => {
    const { db, deps } = kithWorld()
    await provision(
      { ...INPUT, avatarUrl: 'https://cdn.discordapp.com/attachments/1/2/image.png' },
      deps
    )
    const account = await db
      .prepare('select avatar_url from accounts where discord_id = ?1')
      .bind(INPUT.discordId)
      .first<{ avatar_url: string | null }>()
    expect(account?.avatar_url).toBeNull()
  })

  test('refuses what is not a Discord account, a Kith table or a name, making nothing', async () => {
    const { db, deps } = kithWorld()
    await expect(provision({ ...INPUT, discordId: 'nope' }, deps)).rejects.toBeInstanceOf(
      ProvisionRefusal
    )
    await expect(provision({ ...INPUT, kithCampaignId: 'a/b' }, deps)).rejects.toBeInstanceOf(
      ProvisionRefusal
    )
    await expect(provision({ ...INPUT, campaignName: ' ' }, deps)).rejects.toThrow(
      'A Game needs a name'
    )
    const accounts = await db.prepare('select count(*) as n from accounts').first<{ n: number }>()
    expect(accounts?.n).toBe(2)
  })
})

describe('a Game made here alone, linked to the Kith table back-ported for it (ADR-070 §6)', () => {
  const kithWorld = () => {
    const w = world()
    const deps = { ...w.deps, sql: d1Sql(w.db as never) }
    return { ...w, deps }
  }
  const ME = { discordId: '111111111111111111', accountId: 'a-me' }
  const linkOf = (db: ReturnType<typeof world>['db'], gameId: string) =>
    db
      .prepare('select kith_campaign_id from kith_links where game_id = ?1')
      .bind(gameId)
      .first<{ kith_campaign_id: string }>()

  test('links a Game its Organiser runs, and answers its address; again answers the same', async () => {
    const { db, deps, call } = kithWorld()
    const gameId = (await call('games.create', { name: 'Alone' }, ME)) as string
    const input = { discordId: ME.discordId, gameId, kithCampaignId: 'alone' }
    expect(await adopt(input, deps, 7)).toEqual({
      gameId,
      url: `https://salvageunion.io/campaigns/${gameId}`,
    })
    expect(await adopt(input, deps)).toEqual(await adopt(input, deps))
    expect((await linkOf(db, gameId))?.kith_campaign_id).toBe('alone')
  })

  test('refuses someone who only plays in the Game, or is not in it', async () => {
    const { db, deps, call } = kithWorld()
    const gameId = (await call('games.create', { name: 'Alone' }, ME)) as string
    await db
      .prepare('insert into memberships (game_id, discord_id) values (?1, ?2)')
      .bind(gameId, '222222222222222222')
      .run()
    for (const discordId of ['222222222222222222', '333333333333333333'])
      await expect(adopt({ discordId, gameId, kithCampaignId: 'alone' }, deps)).rejects.toThrow(
        'They no longer run that Game'
      )
    expect(await linkOf(db, gameId)).toBeNull()
  })

  test('never moves a Game linked to another Kith table', async () => {
    const { db, deps, call } = kithWorld()
    const gameId = (await call('games.create', { name: 'Alone' }, ME)) as string
    await db.prepare("insert into kith_links values (?1, 'theirs', 1)").bind(gameId).run()
    await expect(
      adopt({ discordId: ME.discordId, gameId, kithCampaignId: 'alone' }, deps)
    ).rejects.toThrow('That Game is linked to another Kith.town table')
    expect((await linkOf(db, gameId))?.kith_campaign_id).toBe('theirs')
    const claimed = await db
      .prepare('select count(*) as n from kith_adoptions')
      .first<{ n: number }>()
    expect(claimed?.n).toBe(0)
  })

  test('refuses a member who no longer mediates: only the Mediator runs it', async () => {
    const { db, deps, call } = kithWorld()
    const gameId = (await call('games.create', { name: 'Alone' }, ME)) as string
    // Handed over: ME plays on, somebody else mediates.
    await db
      .prepare('update memberships set mediator = 0 where game_id = ?1 and discord_id = ?2')
      .bind(gameId, ME.discordId)
      .run()
    await db
      .prepare('insert into memberships (game_id, discord_id, mediator) values (?1, ?2, 1)')
      .bind(gameId, '222222222222222222')
      .run()
    await expect(
      adopt({ discordId: ME.discordId, gameId, kithCampaignId: 'alone' }, deps)
    ).rejects.toThrow('They no longer run that Game')
    expect(await linkOf(db, gameId)).toBeNull()
  })

  test('is done once: an unlink since holds, and the table is no other Game’s', async () => {
    const { db, deps, call } = kithWorld()
    const gameId = (await call('games.create', { name: 'Alone' }, ME)) as string
    const input = { discordId: ME.discordId, gameId, kithCampaignId: 'alone' }
    await adopt(input, deps)
    await db.prepare('delete from kith_links where game_id = ?1').bind(gameId).run()
    expect((await adopt(input, deps)).gameId).toBe(gameId)
    expect(await linkOf(db, gameId)).toBeNull()
    const other = (await call('games.create', { name: 'Other' }, ME)) as string
    await expect(adopt({ ...input, gameId: other }, deps)).rejects.toThrow(
      'That Kith.town table is another Game’s'
    )
  })

  test('its Mediator links it, and a Game that ends lets go of it', async () => {
    const { db, deps, call } = kithWorld()
    const gameId = (await call('games.create', { name: 'Alone' }, ME)) as string
    await adopt({ discordId: ME.discordId, gameId, kithCampaignId: 'alone' }, deps)
    expect((await linkOf(db, gameId))?.kith_campaign_id).toBe('alone')
    await publish(db, `game:${gameId}`, { roster: { gameId, game: null } })
    const left = await db.prepare('select count(*) as n from kith_adoptions').first<{ n: number }>()
    expect(left?.n).toBe(0)
  })

  test('a call cut off before its channel is finished when asked again', async () => {
    const { db, deps, call } = kithWorld()
    const gameId = (await call('games.create', { name: 'Alone' }, ME)) as string
    const input = { discordId: ME.discordId, gameId, kithCampaignId: 'alone' }
    await adopt(input, deps)
    await db.prepare('update kith_adoptions set bound = 0').run()
    expect((await adopt(input, deps)).gameId).toBe(gameId)
    const row = await db.prepare('select bound from kith_adoptions').first<{ bound: number }>()
    expect(row?.bound).toBe(1)
  })

  test('refuses what is not a Kith.town account, a Kith table or a Game', async () => {
    const { deps } = kithWorld()
    const ok = { discordId: '111111111111111111', gameId: 'g', kithCampaignId: 'alone' }
    await expect(adopt({ ...ok, discordId: 'nope' }, deps)).rejects.toThrow(
      'Not a Kith.town account'
    )
    await expect(adopt({ ...ok, kithCampaignId: 'a b' }, deps)).rejects.toThrow(
      'Not a Kith.town table'
    )
    await expect(adopt({ ...ok, gameId: '' }, deps)).rejects.toThrow('Not a Game')
  })
})

describe('a player seated here because they joined the Kith table (ADR-070 §6)', () => {
  const GM: ProvisionInput = {
    discordId: '111111111111111111',
    aliases: [],
    name: 'Morgan',
    avatarUrl: null,
    aliases: [],
    kithCampaignId: 'hollow-crown',
    campaignName: 'The Hollow Crown',
  }
  const RILEY = {
    discordId: '333333333333333333',
    name: 'Riley',
    avatarUrl: null,
    aliases: [],
    kithCampaignId: 'hollow-crown',
    gm: '111111111111111111',
  }
  const kithWorld = () => {
    const w = world()
    const deps = { ...w.deps, sql: d1Sql(w.db as never) }
    return { ...w, deps }
  }
  const memberOf = (db: ReturnType<typeof world>['db'], gameId: string, discordId: string) =>
    db
      .prepare('select mediator from memberships where game_id = ?1 and discord_id = ?2')
      .bind(gameId, discordId)
      .first<{ mediator: number }>()

  test('joins them as a player through the Game’s own invite, minting it if need be', async () => {
    const { db, deps, notesOf } = kithWorld()
    const made = await provision(GM, deps)
    expect(await db.prepare('select 1 from invites').first()).toBeNull()
    expect(await seat(RILEY, deps, 9)).toEqual(made)
    expect(await memberOf(db, made.gameId, RILEY.discordId)).toEqual({ mediator: 0 })
    const account = await db
      .prepare('select name from accounts where discord_id = ?1')
      .bind(RILEY.discordId)
      .first<{ name: string }>()
    expect(account?.name).toBe('Riley')
    expect(notesOf(RILEY.discordId).has(made.gameId)).toBe(true)
    expect(await seated(db, deps.sql, RILEY)).toEqual({ seated: true, gm: GM.discordId })
    expect(await seated(db, deps.sql, { ...RILEY, discordId: GM.discordId })).toEqual({
      seated: false,
      gm: GM.discordId,
    })
  })

  test('uses the invite the Game has, and seats a member no further', async () => {
    const { db, deps, call } = kithWorld()
    const made = await provision(GM, deps)
    const me = {
      discordId: GM.discordId,
      accountId: (await deps.sql.first<{ account_id: string }>(
        'select account_id from accounts where discord_id = ?',
        GM.discordId
      ))!.account_id,
    }
    const code = (await call('invites.link', { gameId: made.gameId }, me)) as string
    await seat(RILEY, deps)
    await seat(RILEY, deps)
    await seat({ ...RILEY, discordId: GM.discordId }, deps)
    const invite = await db.prepare('select code from invites').first<{ code: string }>()
    expect(invite?.code).toBe(code)
    expect(await memberOf(db, made.gameId, GM.discordId)).toEqual({ mediator: 1 })
    const n = await db.prepare('select count(*) as n from memberships').first<{ n: number }>()
    expect(n?.n).toBe(2)
  })

  test('refuses when nothing here, or more than one Game, is linked to the table', async () => {
    const { db, deps } = kithWorld()
    await expect(seat(RILEY, deps)).rejects.toThrow('No Game here is linked to that Kith table')
    expect(await seated(db, deps.sql, RILEY)).toEqual({ seated: false, gm: null })
    await provision(GM, deps)
    await provision({ ...GM, discordId: '222222222222222222' }, deps)
    await expect(seat(RILEY, deps)).rejects.toThrow('More than one Game')
    await expect(seat(RILEY, deps)).rejects.toBeInstanceOf(ProvisionRefusal)
    expect(await seated(db, deps.sql, RILEY)).toEqual({ seated: false, gm: null })
    await expect(seat({ ...RILEY, discordId: 'x' }, deps)).rejects.toThrow(
      'Not a Kith.town account'
    )
    await expect(seat({ ...RILEY, kithCampaignId: 'a b' }, deps)).rejects.toThrow(
      'Not a Kith table'
    )
    expect(await seated(db, deps.sql, { ...RILEY, discordId: 'x' })).toEqual({
      seated: false,
      gm: null,
    })
  })

  test('refuses unless the Game’s Mediator is the one Kith checked', async () => {
    const { db, deps } = kithWorld()
    const made = await provision(GM, deps)
    await expect(seat({ ...RILEY, gm: '999999999999999999' }, deps)).rejects.toThrow(
      'not the one Kith checked'
    )
    await expect(seat({ ...RILEY, gm: undefined as never }, deps)).rejects.toThrow(
      'not the one Kith checked'
    )
    expect(await memberOf(db, made.gameId, RILEY.discordId)).toBeNull()
  })

  test('seats somebody without Discord as Kith names them, and finds them by a Discord attached since', async () => {
    const { db, deps } = kithWorld()
    const made = await provision({ ...GM, discordId: 'account:k-gm' }, deps)
    // Made ahead, tied to their Kith account, so their first Sign in with Kith lands in it.
    const gm = await db
      .prepare(
        "select account_id, discord_id, central_id from accounts where central_id = 'kith:k-gm'"
      )
      .first<{ account_id: string; discord_id: string | null }>()
    expect(gm?.discord_id).toBeNull()
    expect(await memberOf(db, made.gameId, 'account:k-gm')).toEqual({ mediator: 1 })
    const riley = { ...RILEY, discordId: 'account:k-riley', gm: 'account:k-gm' }
    expect(await seat(riley, deps)).toEqual(made)
    expect(await memberOf(db, made.gameId, 'account:k-riley')).toEqual({ mediator: 0 })
    expect(await seated(db, deps.sql, riley)).toEqual({ seated: true, gm: 'account:k-gm' })
    // Named in the Game's roster by their sign-in, as anybody with Discord is.
    expect(
      (await memberAccountNames(db, made.gameId)).find((m) => m.discordId === 'account:k-riley')
        ?.name
    ).toBe(RILEY.name)
    // Riley attached Discord on Kith since: Kith names them by it, with their older name.
    const attached = { ...riley, discordId: RILEY.discordId, aliases: ['account:k-riley'] }
    expect(await seated(db, deps.sql, attached)).toEqual({ seated: true, gm: 'account:k-gm' })
    expect(await seat(attached, deps)).toEqual(made)
    const n = await db.prepare('select count(*) as n from memberships').first<{ n: number }>()
    expect(n?.n).toBe(2)
    // The GM likewise: the same Game, not a second one.
    expect(
      await provision({ ...GM, discordId: '111111111111111111', aliases: ['account:k-gm'] }, deps)
    ).toEqual(made)
  })

  test('takes the Game Kith made for the table over one linked by hand', async () => {
    const { db, deps, call } = kithWorld()
    const made = await provision(GM, deps)
    const other = (await call('games.create', { name: 'Old' })) as string
    await db
      .prepare('insert into kith_links (game_id, kith_campaign_id, linked_at) values (?1, ?2, 0)')
      .bind(other, GM.kithCampaignId)
      .run()
    expect(await seat(RILEY, deps)).toEqual(made)
    expect(await memberOf(db, other, RILEY.discordId)).toBeNull()
    expect(await seated(db, deps.sql, RILEY)).toEqual({ seated: true, gm: GM.discordId })
  })

  test('takes the Game Kith adopted for the table over one linked by hand', async () => {
    const { db, deps, call } = kithWorld()
    const me = { discordId: GM.discordId, accountId: 'a-me' }
    const own = (await call('games.create', { name: 'Mine' }, me)) as string
    await adopt({ discordId: GM.discordId, gameId: own, kithCampaignId: GM.kithCampaignId }, deps)
    const other = (await call('games.create', { name: 'Old' })) as string
    await db
      .prepare('insert into kith_links (game_id, kith_campaign_id, linked_at) values (?1, ?2, 0)')
      .bind(other, GM.kithCampaignId)
      .run()
    expect((await seat(RILEY, deps)).gameId).toBe(own)
    expect(await memberOf(db, other, RILEY.discordId)).toBeNull()
  })

  test('keeps a removal the Mediator made here, until the Game’s own invite brings them back', async () => {
    const { db, deps, call } = kithWorld()
    const made = await provision(GM, deps)
    await seat(RILEY, deps)
    const me = {
      discordId: GM.discordId,
      accountId: (await accountIdOf(deps.sql, GM.discordId)) ?? '',
    }
    await call('games.removeMember', { gameId: made.gameId, userId: RILEY.discordId }, me)
    expect(await memberOf(db, made.gameId, RILEY.discordId)).toBeNull()
    await expect(seat(RILEY, deps)).rejects.toThrow('removed them')
    expect(await memberOf(db, made.gameId, RILEY.discordId)).toBeNull()
    const code = (await call('invites.link', { gameId: made.gameId }, me)) as string
    const riley = {
      discordId: RILEY.discordId,
      accountId: (await accountIdOf(deps.sql, RILEY.discordId)) ?? '',
    }
    await call('invites.redeem', { code }, riley)
    expect(await db.prepare('select 1 from kith_seat_removals').first()).toBeNull()
    // A member stays seated even if a removal lingers (a clear that missed).
    await db
      .prepare(
        'insert into kith_seat_removals (game_id, discord_id, removed_at) values (?1, ?2, 0)'
      )
      .bind(made.gameId, RILEY.discordId)
      .run()
    expect(await seat(RILEY, deps)).toEqual(made)
  })

  test('seats a player who joins by the Game’s own invite at the Kith table too, kept alive past the answer', async () => {
    const { db, deps, call } = kithWorld()
    const made = await provision(GM, deps)
    const me = {
      discordId: GM.discordId,
      accountId: (await accountIdOf(deps.sql, GM.discordId)) ?? '',
    }
    const code = (await call('invites.link', { gameId: made.gameId }, me)) as string
    const asked: string[] = []
    const later: Promise<unknown>[] = []
    let up = true
    const kith = {
      fetch: async (request: Request) => {
        if (!up) throw new TypeError('Network connection lost.')
        asked.push(
          `${request.method} ${new URL(request.url).pathname} ${request.headers.get('kith-viewer')}`
        )
        return Response.json({ seated: true })
      },
    }
    const redeem = (who: { discordId: string; accountId: string }) =>
      gameCall('invites.redeem', { code }, who, {
        ...deps,
        kith: kith as never,
        waitUntil: (work) => later.push(work),
      })
    expect((await redeem({ discordId: RILEY.discordId, accountId: 'a-riley' }))?.ok).toBe(true)
    expect(later).toHaveLength(1)
    await Promise.all(later)
    expect(asked).toEqual([`PUT /v1/campaigns/${GM.kithCampaignId}/seat ${RILEY.discordId}`])
    // A member opening the link again, the Mediator included, sends nothing.
    await redeem({ discordId: RILEY.discordId, accountId: 'a-riley' })
    await redeem(me)
    await Promise.all(later)
    expect(asked).toHaveLength(1)
    // Kith away: the join here stands.
    up = false
    expect((await redeem({ discordId: '444444444444444444', accountId: 'a-sam' }))?.ok).toBe(true)
    await Promise.all(later)
    expect(await memberOf(db, made.gameId, '444444444444444444')).toEqual({ mediator: 0 })
  })

  test('tries again with the room’s own code when the shared copy trails a reset', async () => {
    const { db, deps } = kithWorld()
    const made = await provision(GM, deps)
    await db
      .prepare("insert into invites (code, game_id, created_at) values ('STALE', ?1, 0)")
      .bind(made.gameId)
      .run()
    expect(await seat(RILEY, deps)).toEqual(made)
    expect(await memberOf(db, made.gameId, RILEY.discordId)).toEqual({ mediator: 0 })
  })
})
