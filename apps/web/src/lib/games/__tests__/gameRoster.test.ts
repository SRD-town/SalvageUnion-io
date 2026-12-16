import { describe, expect, test } from 'bun:test'
import type { GameMember } from '../gameRoster'
import {
  crawlerRows,
  groupColumn,
  isTableRunner,
  moveDestinations,
  ownableRows,
  tableCapabilities,
} from '../gameRoster'

/**
 * The Game roster's rules, tested against the same cases as the server.
 *
 * These assertions intentionally read like `rooms/game/__tests__/gameRoster.test.ts`
 * — that is the point. This module exists so the surface can hide what the
 * server would refuse, and the only way that stays true is for both to be
 * pinned to the same table of cases. If one of these ever has to change without
 * its server twin changing, the surface has started lying.
 */

const MEDIATOR: GameMember = {
  userId: 'u-med',
  displayName: 'Mediator',
  mediator: true,
}
const CREATOR: GameMember = {
  userId: 'u-org',
  displayName: 'Organizer',
  mediator: false,
}
const PLAYER: GameMember = {
  userId: 'u-play',
  displayName: 'Player',
  mediator: false,
}

const ALL = [MEDIATOR, CREATOR, PLAYER]

describe('who runs the table', () => {
  test('the Mediator does', () => {
    expect(isTableRunner('u-med', ALL)).toBe(true)
  })

  test('a player does not', () => {
    expect(isTableRunner('u-play', ALL)).toBe(false)
  })

  test('a member who once organised the Game is a player like any other', () => {
    expect(isTableRunner('u-org', ALL)).toBe(false)
  })

  test('a signed-out viewer never does', () => {
    expect(isTableRunner(null, ALL)).toBe(false)
  })

  test('somebody who is not in the game never does', () => {
    expect(isTableRunner('u-stranger', ALL)).toBe(false)
  })
})

describe('what the game will accept', () => {
  test('a player adds crew before any crawler exists — the gate is gone (ADR-037)', () => {
    const caps = tableCapabilities({ viewerId: 'u-play', members: ALL, crawlerCount: 0 })
    expect(caps.canAddCrew).toBe(true)
    expect(caps.addCrewBlocked).toBeNull()
    expect(caps.canRaiseCrawler).toBe(false)
  })

  test('somebody not at the table adds nothing, and is told why', () => {
    const caps = tableCapabilities({ viewerId: 'u-stranger', members: ALL, crawlerCount: 1 })
    expect(caps.canAddCrew).toBe(false)
    // A refusal with no reason reads as a broken button.
    expect(caps.addCrewBlocked).toMatch(/members/i)
  })

  test('the table runner is exempt, or a new game could never be set up', () => {
    const caps = tableCapabilities({ viewerId: 'u-med', members: ALL, crawlerCount: 0 })
    expect(caps.canAddCrew).toBe(true)
    expect(caps.canRaiseCrawler).toBe(true)
    expect(caps.canOfferUnassigned).toBe(true)
  })

  test('only the table runner may leave a character unassigned', () => {
    const caps = tableCapabilities({ viewerId: 'u-play', members: ALL, crawlerCount: 1 })
    expect(caps.canOfferUnassigned).toBe(false)
  })
})

describe('rows carry ownership as a state, never a blank', () => {
  const rows = [
    { _id: 's1', appId: 'a1', ownerId: 'u-play', body: { name: 'Roach-Boy' } },
    { _id: 's2', appId: null, ownerId: null, body: { name: 'Pre-gen' } },
    { _id: 's3', appId: 'a3', ownerId: 'u-med', body: { name: "Someone else's" } },
  ]

  const built = (viewerId: string | null, localIds: string[] = []) =>
    ownableRows({
      kind: 'pilot',
      rows,
      viewerId,
      members: ALL,
      localIds: new Set(localIds),
    })

  test('an unassigned pilot reads as Unassigned and offers to assign it to you', () => {
    const [, pregen] = built('u-play')
    expect(pregen?.owner?.label).toBe('Unassigned')
    expect(pregen?.can.assignSelf).toBe(true)
  })

  test("a crewmate's pilot is neither assignable nor editable", () => {
    const [, , theirs] = built('u-play')
    expect(theirs?.owner?.label).toBe('Mediator')
    expect(theirs?.can.assignSelf).toBe(false)
    expect(theirs?.can.unassign).toBe(false)
    // The sheet is a live editing surface; opening one whose writes the server
    // refuses would be worse than not linking it.
    expect(theirs?.can.openSheet).toBe(false)
  })

  test('your own reads as You, opens, and can be handed back', () => {
    const [mine] = built('u-play')
    expect(mine?.owner?.label).toBe('Mine')
    expect(mine?.can.openSheet).toBe(true)
    expect(mine?.can.unassign).toBe(true)
  })

  test('only the table runner may assign to somebody else, or unassign what a crewmate holds', () => {
    // Mirrors `ownership.assign` and `unassign`: a player places
    // nothing but a free one with themselves.
    for (const row of built('u-play')) expect(row.can.assignTo).toEqual([])
    const [roach, pregen, theirs] = built('u-med')
    expect(roach?.can.unassign).toBe(true)
    expect(pregen?.can.unassign).toBe(false)
    // Everyone but its holder, the table runner included.
    expect(roach?.can.assignTo.map((m) => m.userId)).toEqual(['u-med', 'u-org'])
    expect(pregen?.can.assignTo.map((m) => m.userId)).toEqual(['u-med', 'u-org', 'u-play'])
    expect(theirs?.can.assignTo.map((m) => m.userId)).toEqual(['u-org', 'u-play'])
    // The Organizer runs the table only while nobody mediates.
    for (const row of built('u-org')) expect(row.can.assignTo).toEqual([])
  })

  test('localId is set only when this browser actually holds a copy', () => {
    expect(built('u-play')[0]?.localId).toBeNull()
    expect(built('u-play', ['a1'])[0]?.localId).toBe('a1')
  })

  test('an assigned template pre-gen, with no app id, is held by its body id', () => {
    const [row] = ownableRows({
      kind: 'pilot',
      rows: [{ _id: 's4', appId: null, ownerId: 'u-play', body: { id: 'bonesaw', name: 'B' } }],
      viewerId: 'u-play',
      members: ALL,
      localIds: new Set(['bonesaw']),
    })
    // `LaunchPlay` lists only rows with a local copy, so without this a
    // Starter Set table could never open Play.
    expect(row?.localId).toBe('bonesaw')
  })

  test('a body with no name still renders something', () => {
    const [row] = ownableRows({
      kind: 'mech',
      rows: [{ _id: 's9', appId: null, ownerId: null, body: {} }],
      viewerId: 'u-play',
      members: ALL,
      localIds: new Set(),
    })
    expect(row?.name).toBe('Mech')
  })
})

describe('deleting from a game', () => {
  const rows = [
    { _id: 's1', appId: 'a1', ownerId: 'u-play', body: { name: 'Roach-Boy' } },
    { _id: 's2', appId: null, ownerId: null, body: { name: 'Pre-gen' } },
    { _id: 's3', appId: 'a3', ownerId: 'u-med', body: { name: "Someone else's" } },
  ]

  const built = (viewerId: string | null) =>
    ownableRows({ kind: 'pilot', rows, viewerId, members: ALL, localIds: new Set() })

  test('the owner may delete their own', () => {
    // A Game had no delete at all before this — only handing back, which
    // hands a character over rather than ending it. The reported version was
    // blunter: "u can't delete pilots or mechs".
    const [mine] = built('u-play')
    expect(mine?.can.delete).toBe(true)
  })

  test("nobody may delete a crewmate's, or an unassigned pre-gen", () => {
    const [, pregen, theirs] = built('u-play')
    // Mirrors `assertMayWrite`: an unassigned row has no owner to be, and
    // somebody else's is theirs. Both refuse on the server, so neither offers.
    expect(pregen?.can.delete).toBe(false)
    expect(theirs?.can.delete).toBe(false)
  })

  test('delete is not unassign — a row that can do one can do both', () => {
    // They are separate verbs on purpose: unassigning is generous and reversible,
    // deleting is neither. A surface that collapsed them would guess wrong in
    // the one direction that cannot be undone.
    const [mine] = built('u-play')
    expect(mine?.can.unassign).toBe(true)
    expect(mine?.can.delete).toBe(true)
  })

  test('only the owner may take a pilot or mech out of the game, to your shelves', () => {
    // Mirrors the server's move rule (ADR-037): leaving a Game needs ownership
    // and nothing else, so an unassigned pre-gen and a crewmate's stay put.
    const [mine, pregen, theirs] = built('u-play')
    expect(mine?.can.removeFromGame).toBe(true)
    expect(pregen?.can.removeFromGame).toBe(false)
    expect(theirs?.can.removeFromGame).toBe(false)
  })
})

describe('crawler rows are communal', () => {
  const rows = [{ _id: 'c1', appId: 'ca1', body: { name: '#430 Tenacity' } }]

  test('every member may open one — that is what communal means', () => {
    const [row] = crawlerRows({ rows, tableRunner: false, localIds: new Set() })
    expect(row?.can.openSheet).toBe(true)
    // No owner chip at all: "who owns the crawler" is not a question with an
    // answer, and rendering "Unassigned" would invite somebody to take it.
    expect(row?.owner).toBeNull()
    expect(row?.can.assignSelf).toBe(false)
    expect(row?.can.assignTo).toEqual([])
  })

  test('the primary is marked, and only the table runner may make another one primary', () => {
    const two = [...rows, { _id: 'c2', appId: 'c2', body: { name: 'Second' } }]
    const asRunner = crawlerRows({
      rows: two,
      tableRunner: true,
      localIds: new Set(),
      primaryCrawlerId: two[0]?._id ?? null,
    })
    expect(asRunner.map((r) => r.primary)).toEqual([true, false])
    // Already primary: nothing to make.
    expect(asRunner.map((r) => r.can.makePrimary)).toEqual([false, true])

    const asPlayer = crawlerRows({ rows: two, tableRunner: false, localIds: new Set() })
    expect(asPlayer.every((r) => !r.can.makePrimary)).toBe(true)
  })

  test('only the table runner may take one out of the game (`entities.moveCrawler`)', () => {
    expect(
      crawlerRows({ rows, tableRunner: false, localIds: new Set() })[0]?.can.removeFromGame
    ).toBe(false)
    expect(
      crawlerRows({ rows, tableRunner: true, localIds: new Set() })[0]?.can.removeFromGame
    ).toBe(true)
  })

  test('only the table runner may scrap one', () => {
    expect(crawlerRows({ rows, tableRunner: false, localIds: new Set() })[0]?.can.scrap).toBe(false)
    expect(crawlerRows({ rows, tableRunner: true, localIds: new Set() })[0]?.can.scrap).toBe(true)
  })

  test('and scrapping is the only way to destroy one', () => {
    // No second delete verb beside Scrap: it would be the same destruction
    // under a name the rules do not use, and for the table runner alone either
    // way.
    for (const tableRunner of [false, true]) {
      expect(crawlerRows({ rows, tableRunner, localIds: new Set() })[0]?.can.delete).toBe(false)
    }
  })
})

describe('moveDestinations — the move control lists only what the server accepts', () => {
  const games = [
    { _id: 'g1', name: 'Run by me', tableRunner: true },
    { _id: 'g2', name: 'Run by someone else', tableRunner: false },
  ]
  const labels = (d: ReturnType<typeof moveDestinations>) => d.map((x) => x.label)

  test('a pilot or mech may go to your shelves or any Game I belong to', () => {
    expect(labels(moveDestinations({ kind: 'pilot', current: { kind: 'shelf' }, games }))).toEqual([
      'Training Bay',
      'Run by me',
      'Run by someone else',
    ])
    expect(
      labels(moveDestinations({ kind: 'mech', current: { kind: 'game', gameId: 'g2' }, games }))
    ).toEqual(['Run by someone else', 'Training Bay', 'Run by me'])
  })

  test('a Training Bay crawler may go only into a Game I run', () => {
    expect(
      labels(moveDestinations({ kind: 'crawler', current: { kind: 'shelf' }, games }))
    ).toEqual(['Training Bay', 'Run by me'])
  })

  test('a Game crawler may come out to my shelf only if I run that Game — never Game to Game', () => {
    expect(
      labels(moveDestinations({ kind: 'crawler', current: { kind: 'game', gameId: 'g1' }, games }))
    ).toEqual(['Run by me', 'Training Bay'])
    expect(
      labels(moveDestinations({ kind: 'crawler', current: { kind: 'game', gameId: 'g2' }, games }))
    ).toEqual(['Run by someone else'])
  })

  test('an NPC in no Game is in the Mediator’s Kit, never the Training Bay (r3 K7)', () => {
    expect(labels(moveDestinations({ kind: 'npc', current: { kind: 'shelf' }, games }))).toEqual([
      'Mediator’s Kit',
      'Run by me',
      'Run by someone else',
    ])
  })

  test('a Game I am not in is named, not passed off as Training Bay', () => {
    const [here] = moveDestinations({
      kind: 'pilot',
      current: { kind: 'game', gameId: 'phantom' },
      games,
    })
    expect(here?.label).toBe('Unknown Game')
    expect(here?.container).toEqual({ kind: 'game', gameId: 'phantom' })
  })
})

describe('groupColumn — yours first, then everyone else', () => {
  const ownable = ownableRows({
    kind: 'pilot',
    rows: [
      { _id: 's1', appId: 'a1', ownerId: 'u-med', body: { name: 'Theirs' } },
      { _id: 's2', appId: 'a2', ownerId: 'u-play', body: { name: 'Mine A' } },
      { _id: 's3', appId: null, ownerId: null, body: { name: 'Pre-gen' } },
      { _id: 's4', appId: 'a4', ownerId: 'u-play', body: { name: 'Mine B' } },
    ],
    viewerId: 'u-play',
    members: ALL,
    localIds: new Set(),
  })

  test("the viewer's own rows lead, in listing order; the rest follow, unassigned included", () => {
    const { yours, others } = groupColumn(ownable)
    expect(yours.map((r) => r.name)).toEqual(['Mine A', 'Mine B'])
    expect(others.map((r) => r.name)).toEqual(['Theirs', 'Pre-gen'])
  })

  test('signed out of the Game (no viewer), nothing is yours', () => {
    const rows = ownableRows({
      kind: 'pilot',
      rows: [{ _id: 's2', appId: 'a2', ownerId: 'u-play', body: { name: 'Mine A' } }],
      viewerId: null,
      members: ALL,
      localIds: new Set(),
    })
    expect(groupColumn(rows).yours).toEqual([])
  })

  test('a crawler belongs to nobody, so the column is all others, primary first', () => {
    const crawlers = crawlerRows({
      rows: [
        { _id: 'c1', appId: 'c1', body: { name: 'Old Hulk' } },
        { _id: 'c2', appId: 'c2', body: { name: 'Tenacity' } },
      ],
      tableRunner: false,
      localIds: new Set(),
      primaryCrawlerId: 'c2',
    })
    const { yours, others } = groupColumn(crawlers)
    expect(yours).toEqual([])
    expect(others.map((r) => r.name)).toEqual(['Tenacity', 'Old Hulk'])
  })
})
