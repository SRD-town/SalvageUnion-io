/**
 * The Mediator's Crew board, pure: where a pilot is with a step, the book's
 * step groups, and a step's short column name.
 */

import { describe, expect, test } from 'bun:test'
import { downtimeGuideSteps } from 'game-domain/rules/downtime'
import { boardCell, groupsOf, shortStepName } from '../mediator/downtimeBoard.model'

const at = (over: Partial<Parameters<typeof boardCell>[0]>) =>
  boardCell({
    step: 2,
    current: 2,
    taken: [],
    doneNow: false,
    present: true,
    seatFree: false,
    upkeepSpent: false,
    upkeepDue: true,
    ...over,
  })

describe('boardCell', () => {
  test('a step ahead of the table is empty, whatever was taken', () => {
    expect(at({ step: 5, taken: [5] })).toBe('ahead')
  })

  test('a step behind is done when its op is in, else skipped', () => {
    expect(at({ step: 0, taken: [0] })).toBe('done')
    expect(at({ step: 0 })).toBe('skipped')
  })

  test('the step the table is on: done, working, or away', () => {
    expect(at({ doneNow: true })).toBe('done')
    expect(at({ taken: [2] })).toBe('done')
    expect(at({})).toBe('working')
    expect(at({ present: false })).toBe('away')
  })

  test('Upkeep is the crew’s one payment: Paid or Unpaid for every seat, here or behind', () => {
    expect(at({ step: 1, seatFree: true, upkeepSpent: true })).toBe('paid')
    expect(at({ step: 1, seatFree: true })).toBe('unpaid')
    expect(at({ step: 2, seatFree: true, doneNow: true })).toBe('unpaid')
    expect(at({ step: 2, seatFree: true, present: false })).toBe('unpaid')
  })

  test('with no crawler there is nothing to pay: Upkeep reads as any step', () => {
    expect(at({ step: 1, seatFree: true, upkeepDue: false })).toBe('skipped')
    expect(at({ step: 2, seatFree: true, upkeepDue: false, doneNow: true })).toBe('done')
  })
})

describe('groupsOf', () => {
  test('a section opens a group spanning the steps up to the next', () => {
    expect(
      groupsOf([
        { name: 'A', section: 'Post-Session' },
        { name: 'B' },
        { name: 'C' },
        { name: 'D', section: 'Pre-Session' },
        { name: 'E' },
      ])
    ).toEqual([
      { label: 'Post-Session', span: 3 },
      { label: 'Pre-Session', span: 2 },
    ])
  })

  test('a guide naming no section is one unnamed group', () => {
    expect(groupsOf([{ name: 'A' }, { name: 'B' }])).toEqual([{ label: '', span: 2 }])
  })
})

describe('shortStepName', () => {
  test('a known step reads in a word; an unknown one keeps its name', () => {
    expect(shortStepName('Restore your Mech & Pilot')).toBe('Restore')
    expect(shortStepName('Something new')).toBe('Something new')
  })

  test('every step of the guide has its one word (a renamed step would fall back to its name)', () => {
    expect(downtimeGuideSteps().map((step) => shortStepName(step.name))).toEqual([
      'Tally',
      'Upkeep',
      'Restore',
      'Trade',
      'Craft',
      'Customise',
      'Train',
      'Equipment',
      'Rumours',
      'Prepare',
    ])
  })
})
