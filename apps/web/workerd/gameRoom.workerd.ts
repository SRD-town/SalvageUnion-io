import type { D1Migration } from 'cloudflare:test'
import { applyD1Migrations, runDurableObjectAlarm } from 'cloudflare:test'
import { env, exports as workerExports } from 'cloudflare:workers'
import { beforeAll, describe, expect, it } from 'vitest'
import { pilotFixture } from '../src/components/__tests__/fixtures'
import { handOff } from '../src/rooms/handoff'
import type { GameRoomStub } from '../src/worker/roomStubs'

const exports = workerExports as unknown as {
  GameRoom: { getByName(name: string): GameRoomStub }
}

const { SHARED, TEST_MIGRATIONS } = env as unknown as {
  SHARED: D1Database
  TEST_MIGRATIONS: D1Migration[]
}

// Every room publishes after a change: give it the shared database's tables.
beforeAll(() => applyD1Migrations(SHARED, TEST_MIGRATIONS))

const CREATOR = 'd-org'
const PLAYER = 'd-player'
const profile = (displayName: string) => ({ displayName, avatarUrl: null })

/** A Game in room `gameId`, joined by `PLAYER`, who holds pilot `p1`. */
async function game(gameId: string) {
  const room = exports.GameRoom.getByName(gameId)
  expect(await room.act(CREATOR, 'create', { name: 'Tenacity', profile: profile('Org') })).toEqual({
    ok: true,
  })
  const code = await room.act(CREATOR, 'inviteCode', undefined as never)
  if (!code.ok) throw new Error(code.refusal)
  await room.act(PLAYER, 'redeem', { code: code.value, profile: profile('Player') })
  const pilot = pilotFixture({ id: 'p1', name: 'Pilot p1', callsign: 'p1', classRef: 'salvager' })
  await room.act(PLAYER, 'createUnit', { id: 'p1', kind: 'pilot', body: pilot })
  return room
}

/** Pilot `id`, `PLAYER`'s, as a handoff from their Training Bay brings it in. */
function handedIn(id: string, body: Record<string, unknown>, over: { publicRead?: boolean } = {}) {
  return {
    leaseId: `seed:${id}`,
    from: { kind: 'account' as const, userId: PLAYER },
    unit: {
      id,
      kind: 'pilot' as const,
      ownerId: PLAYER,
      body,
      headSeq: 0,
      fieldSeqs: {},
      publicRead: false,
      ...over,
    },
    ops: [],
    links: [],
    seat: null,
  }
}

const motto = (motto: string, over: object = {}) => ({
  id: crypto.randomUUID(),
  unitId: 'p1',
  baseSeq: 0,
  at: Date.now(),
  kind: 'manual' as const,
  source: 'live-sheet',
  patch: { motto },
  ...over,
})

describe('the Game room over RPC', () => {
  it('starts a Game from a template in one transaction, and files its roster in the shared database', async () => {
    const room = exports.GameRoom.getByName('g-template')
    expect(
      await room.act(CREATOR, 'createFromTemplate', {
        templateId: 'starter-set',
        profile: profile('Org'),
      })
    ).toEqual({ ok: true })
    const read = await room.act(CREATOR, 'read', undefined as never)
    expect(read).toMatchObject({
      ok: true,
      value: { pilotCount: 6, templateOrigin: 'starter-set' },
    })
    await room.republish()
    const row = await SHARED.prepare(
      'select mediator from memberships where game_id = ?1 and discord_id = ?2'
    )
      .bind('g-template', CREATOR)
      .first<{ mediator: number }>()
    // Its creator is its Mediator (the Organiser role is retired).
    expect(row).toEqual({ mediator: 1 })
  })

  it('runs acts with the real applyOp, and answers a refusal', async () => {
    const room = await game('g-acts')
    const op = motto('Keep moving')
    expect(await room.act(PLAYER, 'submit', { ops: [op] })).toEqual({
      ok: true,
      value: { ok: true, applied: [{ id: op.id, seq: 1 }], fresh: [op.id] },
    })
    expect(await room.unitsFor(PLAYER)).toMatchObject([
      { id: 'p1', body: { motto: 'Keep moving' } },
    ])
    expect(await room.unit(PLAYER, 'p1')).toMatchObject({ ownerName: 'Player' })
    expect(await room.act('d-stranger', 'downtime.begin', undefined as never)).toEqual({
      ok: false,
      refusal: 'Not a member of this Game',
    })
    // Not a pilot's field: the schema refuses it, and nothing lands.
    const bad = await room.act(PLAYER, 'submit', { ops: [motto('x', { patch: { motto: 3 } })] })
    expect(bad.ok && bad.value.ok).toBe(false)
  })

  it('moves a unit to another Game room', async () => {
    const from = await game('g-from')
    const to = await game('g-to')
    // The target holds a p1 of its own, so move a second pilot.
    const p2 = pilotFixture({ id: 'p2', name: 'Pilot p2', callsign: 'p2', classRef: 'salvager' })
    await from.act(PLAYER, 'createUnit', { id: 'p2', kind: 'pilot', body: p2 })
    await handOff(from, to, {
      leaseId: 'L-p2',
      unitId: 'p2',
      actor: PLAYER,
      to: { kind: 'game', gameId: 'g-to' },
      at: Date.now(),
    })
    expect((await from.unitsFor(PLAYER)).map((u) => u.id)).toEqual(['p1'])
    expect((await to.unitsFor(PLAYER)).map((u) => u.id).sort()).toEqual(['p1', 'p2'])
  })

  it('the alarm settles an offer its target never answered', async () => {
    const from = await game('g-stale')
    await game('g-stale-to')
    await from.offer({
      leaseId: 'L-stale',
      unitId: 'p1',
      actor: PLAYER,
      to: { kind: 'game', gameId: 'g-stale-to' },
      at: Date.now() - 120_000,
    })
    const leaving = await from.act(PLAYER, 'submit', { ops: [motto('Wait', { baseSeq: null })] })
    expect(leaving).toMatchObject({ ok: false, refusal: expect.stringContaining('on its way') })
    expect(await runDurableObjectAlarm(from as unknown as DurableObjectStub)).toBe(true)
    const back = await from.act(PLAYER, 'submit', { ops: [motto('Back', { baseSeq: null })] })
    expect(back.ok && back.value.ok).toBe(true)
  })
})

describe('the table’s state', () => {
  it('keeps its Scene, area and Safety Protocols in the room’s own SQLite', async () => {
    const room = await game('g-table')
    await room.act(CREATOR, 'setMediator', { userId: CREATOR, mediator: true })
    await room.act(CREATOR, 'scenes.setConditions', { conditions: ['freezing'] })
    expect(await room.act(CREATOR, 'scenes.passHour', undefined as never)).toEqual({
      ok: true,
      value: 1,
    })
    await room.act(CREATOR, 'salvageAreas.set', {
      area: { name: 'Camp', techLevel: 2, supply: 3 },
    })
    expect(await room.act(PLAYER, 'salvageAreas.spend', { pilotId: 'p1' })).toEqual({
      ok: true,
      value: { techLevel: 2, supply: 2 },
    })
    await room.act(PLAYER, 'safety.showStop', undefined as never)
    expect(await room.act(CREATOR, 'safety.stopSign', undefined as never)).toMatchObject({
      value: { stop: { mine: false }, mayLift: true },
    })
  })
})

describe('ending a Game', () => {
  it('lands each unit on its holder’s shelf, and leaves the room empty', async () => {
    const room = await game('g-end')
    expect(await room.disband(CREATOR)).toEqual({ ok: true, value: null })
    const shelf = (
      workerExports as unknown as {
        AccountRoom: {
          getByName(name: string): { unitsFor(actor: string): Promise<{ id: string }[]> }
        }
      }
    ).AccountRoom.getByName(PLAYER)
    expect((await shelf.unitsFor(PLAYER)).map((u) => u.id)).toEqual(['p1'])
    expect(await room.act(CREATOR, 'read', undefined as never)).toEqual({ ok: true, value: null })
  })
})

describe('what the Game room publishes', () => {
  it('writes its shared units to the shared database, and drops them once it is wiped', async () => {
    const room = exports.GameRoom.getByName('g-publish')
    const pilot = pilotFixture({ id: 'p9', name: 'Rosa', callsign: 'Rosa', classRef: 'salvager' })
    await room.act(PLAYER, 'create', { name: 'Tenacity', profile: profile('Player') })
    await room.accept(handedIn('p9', pilot, { publicRead: true }), PLAYER, 1)
    expect(await room.republish()).toEqual({ sheets: 1, homebrew: 0 })
    const row = await SHARED.prepare(
      "select room, preview from public_sheets where kind = 'pilot' and app_id = 'p9'"
    ).first<{ room: string; preview: string }>()
    expect(row?.room).toBe('game:g-publish')
    expect(JSON.parse(row?.preview ?? '{}')).toMatchObject({ gameName: 'Tenacity' })
    expect(await room.disband(PLAYER)).toEqual({ ok: true, value: null })
    expect(await room.republish()).toEqual({ sheets: 0, homebrew: 0 })
    const after = await SHARED.prepare("select room from public_sheets where app_id = 'p9'").first<{
      room: string
    }>()
    // Back on its player's Shelf, whose room now writes its row.
    expect(after?.room).toBe(`account:${PLAYER}`)
  })
})

describe('the Game room’s socket', () => {
  it('opens on a snapshot, and answers an ops batch with applied and ack', async () => {
    const room = (await game('g-socket')) as unknown as GameRoomStub & {
      fetch(url: string, init: RequestInit): Promise<Response>
    }
    const res = await room.fetch('https://room/', {
      headers: { upgrade: 'websocket', 'x-su-member': PLAYER },
    })
    const ws = res.webSocket
    if (ws === null) throw new Error('no socket')
    const heard: { type: string; [key: string]: unknown }[] = []
    ws.addEventListener('message', (e) => heard.push(JSON.parse(String(e.data))))
    ws.accept()
    const settle = () => new Promise((resolve) => setTimeout(resolve, 50))
    await settle()
    expect(heard[0]).toMatchObject({
      type: 'snapshot',
      units: [{ appId: 'p1', gameId: 'g-socket' }],
    })

    const op = motto('Up')
    ws.send(JSON.stringify({ type: 'ops', ops: [op] }))
    await settle()
    expect(heard.slice(-3)).toMatchObject([
      { type: 'applied', unit: { appId: 'p1', headSeq: 1 } },
      { type: 'record', table: 'crew' },
      { type: 'ack', opIds: [op.id] },
    ])
    ws.close(1000)
  })
})
