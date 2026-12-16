import { describe, expect, test } from 'bun:test'
import { mayBindChannel } from '../discord'

describe('mayBindChannel (ADR-068 §6)', () => {
  test('the Mediator, never a player', () => {
    expect(mayBindChannel({ mediator: true })).toBe(true)
    expect(mayBindChannel({ mediator: false })).toBe(false)
  })
})
