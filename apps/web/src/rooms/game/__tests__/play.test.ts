import { describe, expect, test } from 'bun:test'
import { downtimeClaimOpId, downtimeStepOpId } from 'game-domain/ops/downtimeStep'
import {
  CRAFT_STEP_NAME,
  downtimeStepCount,
  downtimeStepNames,
  isUpkeepStep,
} from 'game-domain/rules/downtime'
import { AT, bodies, CREATOR, MEDIATOR, op, PLAYER, STRANGER, table } from './harness'

function seated() {
  const made = table()
  const { room } = made
  room.units.create(PLAYER, { id: 'p1', kind: 'pilot', body: bodies.pilot('p1'), at: AT })
  room.units.create(PLAYER, { id: 'm1', kind: 'mech', body: bodies.mech('m1'), at: AT })
  room.units.create(CREATOR, { id: 'p2', kind: 'pilot', body: bodies.pilot('p2'), at: AT })
  return made
}

describe('seats', () => {
  test('a pilot with no seat sits down on foot at Close range', () => {
    const { room } = seated()
    room.play.setRange(PLAYER, 'p1', 'Long', AT)
    const foot = {
      mount: { kind: 'foot' as const },
      activeEffects: [],
      resolving: null,
      ejected: false,
    }
    expect(room.play.seats(CREATOR)).toEqual([
      { pilotId: 'p1', ...foot, range: 'Long', updatedAt: AT },
      { pilotId: 'p2', ...foot, range: 'Close', updatedAt: null },
    ])
    expect(room.play.seats(STRANGER)).toEqual([])
  })

  test('boarding needs the mech, free and intact; changing mount drops the resolve', () => {
    const { room } = seated()
    expect(() => room.play.board(CREATOR, 'p1', 'm1', AT)).toThrow('another player’s')
    room.play.board(PLAYER, 'p1', 'm1', AT)
    room.play.setResolving(
      PLAYER,
      'p1',
      { ref: 'x', name: 'X', activated: true, applied: false },
      AT
    )
    expect(() => room.play.board(CREATOR, 'p2', 'm1', AT)).toThrow('another player’s')
    room.play.dismount(PLAYER, 'p1', AT)
    expect(room.play.seat('p1')).toMatchObject({ mount: { kind: 'foot' }, resolving: null })
    room.units.submit(PLAYER, [op('m1', { destroyed: true })])
    expect(() => room.play.board(PLAYER, 'p1', 'm1', AT)).toThrow('That Mech is destroyed')
    expect(() => room.play.board(PLAYER, 'p1', 'nope', AT)).toThrow('not in this Game')
  })

  test('a step held offline lands only on the step it follows (r6 A14)', () => {
    const { room } = seated()
    const opened = { ref: 'x', name: 'X', activated: false, applied: false }
    const rolled = { ...opened, activated: true, roll: { roll: 14, band: 'success' as const } }
    room.play.setResolving(PLAYER, 'p1', opened, AT)
    room.play.setResolving(PLAYER, 'p1', rolled, AT, opened)
    room.play.clearResolving(PLAYER, 'p1', AT, rolled)
    expect(room.play.seat('p1')?.resolving).toBeNull()
    // The turn moved on meanwhile: the room closed the resolve, so the held roll is refused.
    room.play.setResolving(PLAYER, 'p1', opened, AT)
    room.play.closeUnapplied(['p1'], AT)
    expect(() => room.play.setResolving(PLAYER, 'p1', rolled, AT, opened)).toThrow(
      'The table moved on while this was offline'
    )
    expect(() => room.play.clearResolving(PLAYER, 'p1', AT, rolled)).toThrow('moved on')
    expect(room.play.seat('p1')?.resolving).toBeNull()
  })

  test('eject leaves the pilot on foot and marked, until they next board', () => {
    const { room } = seated()
    room.play.board(PLAYER, 'p1', 'm1', AT)
    room.play.eject(PLAYER, 'p1', AT)
    expect(room.play.seat('p1')).toMatchObject({ mount: { kind: 'foot' }, ejected: true })
    room.play.board(PLAYER, 'p1', 'm1', AT)
    expect(room.play.seat('p1')?.ejected).toBe(false)
  })

  test('switched-on effects last through a dismount, until switched off', () => {
    const { room } = seated()
    room.play.board(PLAYER, 'p1', 'm1', AT)
    room.play.toggleEffect(PLAYER, 'p1', 'smoke', AT)
    room.play.dismount(PLAYER, 'p1', AT)
    expect(room.play.seat('p1')?.activeEffects).toEqual(['smoke'])
    room.play.board(PLAYER, 'p1', 'm1', AT)
    expect(room.play.seat('p1')?.activeEffects).toEqual(['smoke'])
  })

  test('effects toggle; a bad range is a defect', () => {
    const { room } = seated()
    room.play.toggleEffect(PLAYER, 'p1', 'smoke', AT)
    room.play.toggleEffect(PLAYER, 'p1', 'flare', AT)
    room.play.toggleEffect(PLAYER, 'p1', 'smoke', AT)
    expect(room.play.seat('p1')?.activeEffects).toEqual(['flare'])
    expect(() => room.play.setRange(PLAYER, 'p1', 'Orbit', AT)).toThrow('Not one of RANGE_BANDS')
    room.play.clearResolving(PLAYER, 'p1', AT)
  })
})

describe('Downtime', () => {
  test('the Mediator runs it; a member is done once their pilots took the step', () => {
    const { room } = seated()
    expect(room.play.downtime(PLAYER)?.running).toBe(false)
    expect(() => room.play.beginDowntime(PLAYER, AT)).toThrow('Only the Mediator')
    expect(room.play.beginDowntime(MEDIATOR, AT)).toBe(true)
    const runId = room.play.downtime(PLAYER)?.runId ?? ''
    expect(room.play.beginDowntime(MEDIATOR, AT + 1)).toBe(false)
    expect(room.play.downtime(PLAYER)?.runId).toBe(runId)

    const take = (pilotId: string, stepIndex: number) =>
      op(pilotId, {}, { id: downtimeStepOpId(runId, pilotId, stepIndex), source: 'downtime' })
    expect(room.play.downtime(PLAYER)?.completedBy).toEqual([])
    room.units.submit(PLAYER, [take('p1', 0)])
    expect(room.play.downtime(PLAYER)?.completedBy).toEqual([
      { userId: PLAYER, displayName: 'Player' },
    ])
    room.play.setDowntimeStep(MEDIATOR, 2)
    expect(room.play.downtime(PLAYER)).toMatchObject({ stepIndex: 2, completedBy: [] })
    // Back to a step already taken: still done, never offered again.
    room.play.setDowntimeStep(MEDIATOR, 0)
    expect(room.play.downtime(PLAYER)?.completedBy.map((m) => m.userId)).toEqual([PLAYER])
    room.play.setDowntimeStep(MEDIATOR, 999)
    expect(room.play.downtime(PLAYER)?.stepIndex).toBe(downtimeStepCount() - 1)
    room.play.endDowntime(MEDIATOR)
  })

  test('a member with two pilots is done once both took it; one with none never counts', () => {
    const { room } = seated()
    room.units.create(PLAYER, { id: 'p3', kind: 'pilot', body: bodies.pilot('p3'), at: AT })
    room.play.beginDowntime(MEDIATOR, AT)
    const runId = room.play.downtime(PLAYER)?.runId ?? ''
    const take = (pilotId: string) =>
      op(pilotId, {}, { id: downtimeStepOpId(runId, pilotId, 0), source: 'downtime' })
    room.units.submit(PLAYER, [take('p1')])
    expect(room.play.downtime(PLAYER)?.completedBy).toEqual([])
    room.units.submit(PLAYER, [take('p3')])
    expect(room.play.downtime(PLAYER)?.completedBy.map((m) => m.userId)).toEqual([PLAYER])
  })

  // r6 D2 (LG6-13): Upkeep has nothing for a player's seat, so nobody presses Mark done on it.
  test('a seat-free step counts as done for every member with a pilot', () => {
    const { room } = seated()
    room.play.beginDowntime(MEDIATOR, AT)
    const upkeep = Array.from({ length: downtimeStepCount() }, (_, i) => i).find(isUpkeepStep)
    if (upkeep === undefined) throw new Error('the guide has no upkeep step')
    room.play.setDowntimeStep(MEDIATOR, upkeep)
    expect(room.play.downtime(PLAYER)?.completedBy.map((m) => m.userId)).toEqual(
      [CREATOR, PLAYER].sort()
    )
    room.play.advanceDowntime(MEDIATOR)
    expect(room.play.downtime(PLAYER)?.completedBy).toEqual([])
  })

  // r6 D1 (LG6-12): Tally Salvage told players to write their Scrap down.
  test('Tally Salvage moves a pilot’s carried Scrap into the crawler, once, at its player’s press', () => {
    const { room } = seated()
    room.units.create(MEDIATOR, { id: 'c1', kind: 'crawler', body: bodies.crawler('c1'), at: AT })
    room.units.submit(PLAYER, [
      op('p1', {
        genericInventory: [
          { id: 'a', name: 'Tech 1 Scrap', slotCost: 3, qty: 2 },
          { id: 'b', name: 'Rope', slotCost: 1 },
        ],
      }),
      op('m1', {
        cargoLots: [
          { id: 'l', kind: 'bulk', name: 'Tech 2 Scrap', cat: 'SCRAP', tl: 2, qty: 3, units: 3 },
        ],
      }),
    ])
    const args = { pilotId: 'p1', mechId: 'm1', crawlerId: 'c1' }
    expect(() => room.play.moveScrap(PLAYER, args, AT)).toThrow('Downtime is not running')
    room.play.beginDowntime(MEDIATOR, AT)
    // Another player's pilot is not theirs to move, nor is it the Mediator's under the recommended ruling.
    expect(() => room.play.moveScrap(CREATOR, args, AT)).toThrow()
    expect(() => room.play.moveScrap(MEDIATOR, args, AT)).toThrow()
    expect(room.play.moveScrap(PLAYER, args, AT)).toEqual({ 1: 2, 2: 3 })
    expect(room.store.unit('c1')?.body).toMatchObject({ scrapPool: { tl1: 2, tl2: 3 } })
    expect(room.store.unit('p1')?.body.genericInventory).toEqual([
      { id: 'b', name: 'Rope', slotCost: 1 },
    ])
    expect(room.store.unit('m1')?.body.cargoLots).toEqual([])
    const read = room.play.downtime(MEDIATOR)
    expect(read?.scrapMoved).toEqual(['p1'])
    // The move took the step.
    expect(read?.completedBy.map((m) => m.userId)).toEqual([PLAYER])
    expect(room.play.moveScrap(PLAYER, args, AT)).toBeNull()
    expect(room.store.unit('c1')?.body).toMatchObject({ scrapPool: { tl1: 2, tl2: 3 } })
    // Out of Tally Salvage, and with nothing to move, it is refused in words.
    room.play.advanceDowntime(MEDIATOR)
    expect(() =>
      room.play.moveScrap(CREATOR, { pilotId: 'p2', mechId: null, crawlerId: 'c1' }, AT)
    ).toThrow('Scrap is moved in the Tally Salvage step')
    room.play.setDowntimeStep(MEDIATOR, 0)
    expect(() =>
      room.play.moveScrap(CREATOR, { pilotId: 'p2', mechId: null, crawlerId: 'c1' }, AT)
    ).toThrow('There is no Scrap to move')
  })

  /** The run's claim op on the crawler: its id names the run and the claim. */
  function claimOp(
    room: ReturnType<typeof seated>['room'],
    claim: 'upkeep' | 'nanites',
    patch = {}
  ) {
    const runId = room.play.downtime(MEDIATOR)?.runId ?? ''
    return op('c1', patch, { id: downtimeClaimOpId(runId, claim), baseSeq: null, source: 'play' })
  }

  test('upkeep is paid once, in its own step, with its Scrap in the same write', () => {
    const { room } = seated()
    room.units.create(MEDIATOR, { id: 'c1', kind: 'crawler', body: bodies.crawler('c1'), at: AT })
    room.play.beginDowntime(MEDIATOR, AT)
    const upkeep = Array.from({ length: downtimeStepCount() }, (_, i) => i).find(isUpkeepStep)
    if (upkeep === undefined) throw new Error('the guide has no upkeep step')
    const paid = claimOp(room, 'upkeep', { upgradePool: 3 })
    if (upkeep !== 0) {
      expect(() => room.play.claim(MEDIATOR, 'upkeep', paid)).toThrow('Upkeep is paid in')
    }
    room.play.setDowntimeStep(MEDIATOR, upkeep)
    expect(room.play.downtime(PLAYER)?.upkeepSpent).toBe(false)
    expect(() => room.play.claim(MEDIATOR, 'upkeep', { ...paid, id: 'elsewhere' })).toThrow(
      'not this Downtime'
    )
    expect(room.play.claim(MEDIATOR, 'upkeep', paid)).toBe(true)
    expect(room.play.claim(MEDIATOR, 'upkeep', { ...paid, patch: { upgradePool: 6 } })).toBe(false)
    expect(room.store.unit('c1')?.body).toMatchObject({ upgradePool: 3 })
    expect(room.play.downtime(PLAYER)?.upkeepSpent).toBe(true)
  })

  test('a Downtime that paid its Upkeep under the old flag stays paid', () => {
    const { room } = seated()
    room.units.create(MEDIATOR, { id: 'c1', kind: 'crawler', body: bodies.crawler('c1'), at: AT })
    room.play.beginDowntime(MEDIATOR, AT)
    const upkeep = Array.from({ length: downtimeStepCount() }, (_, i) => i).find(isUpkeepStep) ?? 0
    room.play.setDowntimeStep(MEDIATOR, upkeep)
    room.store.rows('update downtime_run set upkeep_spent = 1')
    room.play.advanceDowntime(MEDIATOR)
    room.play.setDowntimeStep(MEDIATOR, upkeep)
    expect(room.play.downtime(PLAYER)?.upkeepSpent).toBe(true)
    expect(room.play.claim(MEDIATOR, 'upkeep', claimOp(room, 'upkeep'))).toBe(false)
  })

  test('Nanites are processed once, in the Craft step, by the Mediator', () => {
    const { room } = seated()
    room.units.create(MEDIATOR, { id: 'c1', kind: 'crawler', body: bodies.crawler('c1'), at: AT })
    room.play.beginDowntime(MEDIATOR, AT)
    const craft = downtimeStepNames().indexOf(CRAFT_STEP_NAME)
    if (craft < 1) throw new Error('the guide has no Craft step after the first')
    expect(() => room.play.claim(MEDIATOR, 'nanites', claimOp(room, 'nanites'))).toThrow(
      'Nanites are processed in'
    )
    room.play.setDowntimeStep(MEDIATOR, craft)
    expect(() => room.play.claim(PLAYER, 'nanites', claimOp(room, 'nanites'))).toThrow()
    expect(() =>
      room.play.claim(MEDIATOR, 'nanites', { ...claimOp(room, 'nanites'), unitId: 'p1' })
    ).toThrow('not a crawler')
    expect(room.play.claim(MEDIATOR, 'nanites', claimOp(room, 'nanites'))).toBe(true)
    expect(room.play.claim(MEDIATOR, 'nanites', claimOp(room, 'nanites'))).toBe(false)
    room.play.endDowntime(MEDIATOR)
    room.play.beginDowntime(MEDIATOR, AT + 1)
    room.play.setDowntimeStep(MEDIATOR, craft)
    expect(room.play.claim(MEDIATOR, 'nanites', claimOp(room, 'nanites'))).toBe(true)
  })

  test('a step a pilot applies twice lands once', () => {
    const { room } = seated()
    room.play.beginDowntime(MEDIATOR, AT)
    const runId = room.play.downtime(PLAYER)?.runId ?? ''
    const step = op(
      'p1',
      { currentHP: 10 },
      { id: downtimeStepOpId(runId, 'p1', 0), source: 'downtime' }
    )
    room.units.submit(PLAYER, [step])
    room.units.submit(PLAYER, [{ ...step, patch: { currentHP: 99 } }])
    expect(room.units.list(PLAYER).find((u) => u.id === 'p1')?.body.currentHP).toBe(10)
    expect(room.play.downtime(CREATOR)?.doneSteps).toEqual({ p1: [0], p2: [] })
  })
})
