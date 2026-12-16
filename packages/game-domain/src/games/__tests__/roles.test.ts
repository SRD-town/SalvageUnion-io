import { describe, expect, test } from 'bun:test'
import { hasMediator, runsTable } from '../roles'

const MEDIATOR = { mediator: true }
const PLAYER = { mediator: false }

describe('whether the game has a Mediator', () => {
  test('it does when any member mediates', () => {
    expect(hasMediator([MEDIATOR, PLAYER])).toBe(true)
  })

  test('players alone have none', () => {
    expect(hasMediator([PLAYER, PLAYER])).toBe(false)
    expect(hasMediator([])).toBe(false)
  })
})

describe('who runs the table (GM and players, nothing between)', () => {
  test('the Mediator does; a player never does', () => {
    expect(runsTable(MEDIATOR)).toBe(true)
    expect(runsTable(PLAYER)).toBe(false)
  })
})
