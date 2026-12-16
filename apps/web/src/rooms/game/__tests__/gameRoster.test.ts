import { describe, expect, test } from 'bun:test'
import { runAct } from '../acts'
import { GAME_ROOM_ONE_GM } from '../schema'
import {
  AT,
  bodies,
  CREATOR,
  emptyRoom,
  MEDIATOR,
  PLAYER,
  profile,
  STRANGER,
  table,
} from './harness'

describe('making a Game', () => {
  test('its maker is its Mediator, the Game’s GM', () => {
    const { room } = emptyRoom()
    room.roster.create(CREATOR, {
      gameId: 'g1',
      name: '  Tenacity ',
      profile: profile('Org'),
      at: AT,
    })
    expect(room.roster.read(CREATOR)).toMatchObject({
      gameId: 'g1',
      name: 'Tenacity',
      mediator: true,
      tableRunner: true,
      memberCount: 1,
      crawlerName: null,
    })
    expect(() =>
      emptyRoom().room.roster.create(CREATOR, {
        gameId: 'g2',
        name: ' ',
        profile: profile('O'),
        at: AT,
      })
    ).toThrow('A Game needs a name')
  })

  test('a stranger cannot tell the Game exists', () => {
    const { room } = table()
    expect(room.roster.read(STRANGER)).toBeNull()
    expect(room.roster.members(STRANGER)).toEqual([])
  })

  test('only the Mediator hands the table over, and a Game always keeps one', () => {
    const { room } = table('g1', { mediator: false })
    expect(room.roster.read(CREATOR)?.tableRunner).toBe(true)
    expect(() => room.roster.setMediator(PLAYER, PLAYER, true)).toThrow('Only the Mediator')
    expect(() => room.roster.setMediator(CREATOR, CREATOR, false)).toThrow('keeps its Mediator')
    // Appointing is the hand over: the one appointing stands down with it.
    room.roster.setMediator(CREATOR, PLAYER, true)
    expect(room.roster.read(CREATOR)?.tableRunner).toBe(false)
    expect(room.roster.read(PLAYER)?.tableRunner).toBe(true)
    // The Mediator who handed it over plays on, and is no longer theirs to keep.
    expect(() => room.roster.inviteCode(CREATOR, AT)).toThrow('Only the Mediator')
    expect(room.roster.leaving(CREATOR, CREATOR, AT)).toEqual([])
  })

  test('a Game from before one GM thins to one Mediator: the others may stand down or leave', () => {
    const { room } = table()
    room.store.rows('update members set mediator = 1 where user_id = ?', PLAYER)
    // A co-Mediator may leave while another Mediator stays…
    expect(room.roster.leaving(PLAYER, PLAYER, AT)).toEqual([])
    room.roster.forgetMember(PLAYER)
    // …but the last one keeps the Game.
    expect(() => room.roster.leaving(MEDIATOR, MEDIATOR, AT)).toThrow('cannot leave')
  })

  test('a page from before one GM hands over in two steps, and its second is no error', () => {
    const { room } = table()
    room.roster.setMediator(MEDIATOR, PLAYER, true)
    expect(() => room.roster.setMediator(MEDIATOR, MEDIATOR, false)).not.toThrow()
    expect(room.roster.read(PLAYER)?.mediator).toBe(true)
  })

  test('a hand over leaves one Mediator, however many there were', () => {
    const { room } = table()
    room.store.rows('update members set mediator = 1 where user_id = ?', PLAYER)
    room.roster.setMediator(MEDIATOR, CREATOR, true)
    const mediators = room.store
      .members()
      .filter((m) => m.mediator)
      .map((m) => m.userId)
    expect(mediators).toEqual([CREATOR])
  })

  test('a Game whose Organiser stood in for a Mediator makes them its Mediator (the role retired)', () => {
    const { room, sql } = table('g1', { mediator: false })
    // As a room was before: its creator the Organiser, nobody mediating.
    sql.exec('update members set mediator = 0, organizer = 1 where user_id = ?', CREATOR)
    sql.exec('update members set organizer = 0 where user_id != ?', CREATOR)
    for (const statement of GAME_ROOM_ONE_GM) sql.exec(statement)
    expect(room.roster.read(CREATOR)).toMatchObject({ mediator: true, tableRunner: true })
    expect(room.roster.read(PLAYER)).toMatchObject({ mediator: false })
  })

  test('a Game with a Mediator keeps them; its Organiser plays on (the role retired)', () => {
    const { room, sql } = table()
    sql.exec('update members set organizer = 1 where user_id = ?', CREATOR)
    for (const statement of GAME_ROOM_ONE_GM) sql.exec(statement)
    expect(room.roster.read(MEDIATOR)).toMatchObject({ mediator: true })
    expect(room.roster.read(CREATOR)).toMatchObject({ mediator: false, tableRunner: false })
    expect(room.roster.members(CREATOR).map((m) => m.userId)).toContain(CREATOR)
  })
})

describe("a Game's settings and plan (ADR-067)", () => {
  test('the Mediator renames it and says what it is; nobody else does', () => {
    const { room } = table()
    expect(() => room.roster.updateSettings(PLAYER, { name: 'Mine' })).toThrow('Only the Mediator')
    expect(() => room.roster.updateSettings(CREATOR, { name: 'Mine' })).toThrow('Only the Mediator')
    room.roster.updateSettings(MEDIATOR, { name: '  Rust Coast ', description: ' A long haul. ' })
    expect(room.roster.read(PLAYER)).toMatchObject({
      name: 'Rust Coast',
      description: 'A long haul.',
    })
    expect(() => room.roster.updateSettings(MEDIATOR, { name: ' ' })).toThrow('A Game needs a name')
    expect(() => room.roster.updateSettings(MEDIATOR, { description: 'x'.repeat(281) })).toThrow(
      'at most 280'
    )
    // Blank clears it; the name is left alone.
    room.roster.updateSettings(MEDIATOR, { description: '  ' })
    expect(room.roster.read(PLAYER)).toMatchObject({ name: 'Rust Coast', description: null })
  })

  test("the plan is the table runner's alone, and reads empty until written", () => {
    const { room } = table()
    expect(room.plan.read(MEDIATOR)).toEqual({ schemaVersion: 1, notes: '', sessions: [] })
    expect(() => room.plan.read(PLAYER)).toThrow()
    const plan = {
      schemaVersion: 1 as const,
      notes: 'The Glass Wastes.',
      sessions: [{ id: 's1', date: '2026-12-01', title: 'The crossing', note: 'Ambush at dusk.' }],
    }
    expect(() => room.plan.write(PLAYER, plan, AT)).toThrow()
    room.plan.write(MEDIATOR, plan, AT)
    expect(room.plan.read(MEDIATOR)).toEqual(plan)
    // A scene may name an encounter: the shape is there for the next layer.
    const withScene = {
      ...plan,
      sessions: [{ ...plan.sessions[0], scenes: [{ id: 'c1', title: 'Dusk', encounterId: 'e1' }] }],
    }
    room.plan.write(MEDIATOR, withScene, AT + 1)
    expect(room.plan.read(MEDIATOR).sessions[0]?.scenes).toEqual([
      { id: 'c1', title: 'Dusk', encounterId: 'e1' },
    ])
  })
})

describe('a plan’s notes are their author’s (ADR-067 §4, r2 B3)', () => {
  const plan = {
    schemaVersion: 1 as const,
    notes: 'Vex works for the corpo.',
    sessions: [{ id: 's1', date: '2026-12-01', title: 'The crossing', note: 'Ambush at dusk.' }],
  }
  const handOver = (room: ReturnType<typeof table>['room'], to: string, from: string) => {
    const c = { room, actor: from, gameId: 'g1', at: AT + 5 }
    expect(runAct(c, 'setMediator', { userId: to, mediator: true }).ok).toBe(true)
    expect(room.store.member(from)?.mediator).toBe(false)
  }

  test('handing the table over shows the next Mediator the sessions and no note', () => {
    const { room } = table()
    room.plan.write(MEDIATOR, plan, AT)
    handOver(room, PLAYER, MEDIATOR)
    expect(room.plan.read(PLAYER)).toEqual({
      schemaVersion: 1,
      notes: '',
      sessions: [{ id: 's1', date: '2026-12-01', title: 'The crossing', note: '' }],
    })
    // What the new Mediator writes is theirs, and the first one's is kept for them.
    room.plan.write(
      PLAYER,
      { ...plan, notes: 'Mine now.', sessions: [{ ...plan.sessions[0], note: '' }] },
      AT + 6
    )
    handOver(room, MEDIATOR, PLAYER)
    expect(room.plan.read(MEDIATOR)).toEqual(plan)
    handOver(room, PLAYER, MEDIATOR)
    expect(room.plan.read(PLAYER).notes).toBe('Mine now.')
  })

  test('notes kept before they had authors belong to whoever ran the table then', () => {
    const { room, sql } = table()
    // A row as it was written before notes had authors.
    sql.exec('insert into plan (id, body, updated_at) values (1, ?, ?)', JSON.stringify(plan), AT)
    expect(room.plan.read(MEDIATOR)).toEqual(plan)
    handOver(room, PLAYER, MEDIATOR)
    expect(room.plan.read(PLAYER).notes).toBe('')
    expect(room.plan.read(PLAYER).sessions[0]?.note).toBe('')
    room.plan.write(PLAYER, { ...plan, notes: 'New hand.' }, AT + 7)
    handOver(room, MEDIATOR, PLAYER)
    expect(room.plan.read(MEDIATOR)).toEqual(plan)
  })

  test('a Mediator who deletes their account takes their unsigned notes; the next GM never reads them', () => {
    const { room, sql } = table()
    sql.exec('insert into plan (id, body, updated_at) values (1, ?, ?)', JSON.stringify(plan), AT)
    expect(room.forget(MEDIATOR, AT + 5)).toEqual({ empty: false, promoted: CREATOR })
    expect(room.plan.read(CREATOR).notes).toBe('')
    expect(room.plan.read(CREATOR).sessions[0]?.note).toBe('')
  })

  // MD4-17: the dialog promised the notes stay theirs, and no door reached them.
  test('a former Mediator reads back what they wrote, and only that', () => {
    const { room } = table()
    expect(room.plan.readOwn(MEDIATOR)).toBeNull()
    room.plan.write(MEDIATOR, plan, AT)
    handOver(room, PLAYER, MEDIATOR)
    // Their notes, each session's with its day; the title is the table's, not theirs to read now.
    expect(room.plan.readOwn(MEDIATOR)).toEqual({
      notes: 'Vex works for the corpo.',
      sessions: [{ date: '2026-12-01', note: 'Ambush at dusk.' }],
    })
    // The new Mediator wrote nothing, and reads nobody else's.
    expect(room.plan.readOwn(PLAYER)).toBeNull()
    expect(() => room.plan.readOwn('stranger')).toThrow()
  })

  test('notes kept before they had authors are read back by whoever ran the table then', () => {
    const { room, sql } = table()
    sql.exec('insert into plan (id, body, updated_at) values (1, ?, ?)', JSON.stringify(plan), AT)
    // No author yet: a player is never handed them.
    expect(room.plan.readOwn(PLAYER)).toBeNull()
    handOver(room, PLAYER, MEDIATOR)
    expect(room.plan.readOwn(MEDIATOR)?.notes).toBe('Vex works for the corpo.')
    expect(room.plan.readOwn(PLAYER)).toBeNull()
  })

  test('a session removed takes every author’s note for it', () => {
    const { room } = table()
    room.plan.write(MEDIATOR, plan, AT)
    handOver(room, PLAYER, MEDIATOR)
    room.plan.write(PLAYER, { schemaVersion: 1, notes: '', sessions: [] }, AT + 6)
    handOver(room, MEDIATOR, PLAYER)
    expect(room.plan.read(MEDIATOR)).toEqual({ schemaVersion: 1, notes: plan.notes, sessions: [] })
  })

  test('any member reads the coming session days, and nothing else of the plan', () => {
    const { room } = table()
    room.plan.write(
      MEDIATOR,
      {
        ...plan,
        sessions: [
          ...plan.sessions,
          { id: 's0', date: '2026-11-01', note: 'Past.' },
          { id: 's2', note: 'Undated.' },
        ],
      },
      AT
    )
    // A day's grace: a member west of the room is still in yesterday.
    expect(room.roster.read(PLAYER, Date.UTC(2026, 10, 21))?.sessionDays).toEqual(['2026-12-01'])
    expect(room.roster.read(PLAYER, Date.UTC(2026, 11, 2, 12))?.sessionDays).toEqual(['2026-12-01'])
    expect(room.roster.read(PLAYER, Date.UTC(2026, 11, 3))?.sessionDays).toEqual([])
  })
})

describe('the invite URL', () => {
  test('one code per Game, minted once; joining twice is not an error', () => {
    const { room, code } = table()
    expect(room.roster.inviteCode(MEDIATOR, AT)).toBe(code)
    expect(() => room.roster.inviteCode(PLAYER, AT)).toThrow('Only the Mediator')
    expect(room.roster.redeem(PLAYER, ` ${code.toLowerCase()} `, profile('Player'), AT)).toBe(
      'already'
    )
    expect(room.roster.redeem(PLAYER, code, profile('Player'), AT)).toBe('already')
  })

  test('a reset stops every old code, but nobody seated is removed', () => {
    const { room, code } = table()
    const { code: next, revoked } = room.roster.resetInvite(MEDIATOR, AT + 10)
    expect(revoked).toEqual([code])
    expect(() => room.roster.redeem(STRANGER, code, profile('S'), AT)).toThrow('no longer works')
    expect(room.roster.redeem(PLAYER, code, profile('Player'), AT)).toBe('already')
    expect(room.roster.redeem(STRANGER, next, profile('S'), AT)).toBe('joined')
    expect(() => room.roster.redeem(STRANGER, 'NOPE', profile('S'), AT)).toThrow('not valid')
  })

  test('a profile change reaches the roster', () => {
    const { room } = table()
    room.roster.updateProfile(PLAYER, { displayName: 'Rook', avatarUrl: 'https://a/b.png' })
    expect(room.roster.members(CREATOR).find((m) => m.userId === PLAYER)).toMatchObject({
      displayName: 'Rook',
      avatarUrl: 'https://a/b.png',
    })
  })
})

describe('ending a Game', () => {
  test('everything somebody built goes to a Training Bay, and the Game refuses all else', () => {
    const { room } = table()
    room.units.create(PLAYER, { id: 'p1', kind: 'pilot', body: bodies.pilot('p1'), at: AT })
    room.units.create(PLAYER, { id: 'p2', kind: 'pilot', body: bodies.pilot('p2'), at: AT })
    room.units.unassign(PLAYER, 'p2', AT)
    room.units.create(MEDIATOR, { id: 'c1', kind: 'crawler', body: bodies.crawler('c1'), at: AT })
    room.opposition.addNpc(MEDIATOR, { name: 'Raider' }, AT)

    expect(() => room.roster.disband(CREATOR, AT)).toThrow('Only the Mediator')
    const first = room.roster.disband(MEDIATOR, AT)
    expect(first.deliveries.map((d) => [d.parcel.unit.id, d.to]).sort()).toEqual([
      ['c1', MEDIATOR],
      ['p1', PLAYER],
      ['p2', MEDIATOR],
    ])
    expect(first.deliveries[0]?.parcel.links).toEqual([])
    // MD3-03: what is on the field goes with the Game, handed to nobody.
    expect(first).toEqual({ deliveries: first.deliveries })
    expect(() => room.units.submit(PLAYER, [])).not.toThrow()
    expect(() =>
      room.units.create(PLAYER, { id: 'p3', kind: 'pilot', body: bodies.pilot('p3'), at: AT })
    ).toThrow('This Game is ending')
    // Asked again, it answers the same leases, so a retry delivers each once.
    expect(room.roster.disband(MEDIATOR, AT + 1).deliveries.map((d) => d.parcel.leaseId)).toEqual(
      first.deliveries.map((d) => d.parcel.leaseId)
    )
  })

  test('a deleted account takes its builds, and the Mediator’s role passes on', () => {
    const { room } = table()
    room.units.create(MEDIATOR, { id: 'p1', kind: 'pilot', body: bodies.pilot('p1'), at: AT })
    room.units.create(MEDIATOR, { id: 'c1', kind: 'crawler', body: bodies.crawler('c1'), at: AT })
    expect(room.roster.forgetMember(MEDIATOR)).toEqual({ empty: false, promoted: CREATOR })
    expect(room.units.list(PLAYER).map((u) => u.id)).toEqual(['c1'])
    // The longest-standing member left is the Game's GM now.
    expect(room.roster.read(CREATOR)?.mediator).toBe(true)
    expect(room.roster.read(PLAYER)?.mediator).toBe(false)
    room.roster.forgetMember(PLAYER)
    expect(room.roster.forgetMember(CREATOR)).toEqual({ empty: true })
  })
})
