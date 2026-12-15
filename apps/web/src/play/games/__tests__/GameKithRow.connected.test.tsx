import { afterAll, afterEach, describe, expect, test } from 'bun:test'
import { act, cleanup, fireEvent, render, within } from '@testing-library/react'

/**
 * A Game's Kith table on its page (`../GameKithRow.tsx`, ADR-069): Kith's
 * invitation for the Organiser of an unlinked Game, nothing for anyone else;
 * none where Kith is unbound; a linked Game's panel with its next session and
 * the member's own answer; and nothing at all while Kith can't be reached.
 */

import { installServerMocks } from '../../../components/__tests__/serverMock'

const calls: { name: string; args: unknown }[] = []
let kith: { bound: boolean; table: unknown } = { bound: true, table: null }
const serverMocks = await installServerMocks({
  call: (name, args) => {
    calls.push({ name, args })
    return kith
  },
})

const { GameKithRow } = await import('../GameKithRow')

afterEach(() => {
  cleanup()
  calls.length = 0
})

afterAll(() => serverMocks.restore())

const TABLE = {
  campaignId: 'c1',
  name: 'The Hollow Crown',
  url: 'https://kith.town/table/campaign/c1',
  member: true,
  runs: false,
  next: {
    sessionId: 's1',
    title: 'Session 4',
    startsAt: Date.UTC(2027, 0, 15, 19),
    tally: { in: 2, maybe: 1, out: 0, noReply: 1 },
    canAnswer: true,
    myIntent: 'maybe',
  },
}

async function renderRow(
  props: { linked: boolean; organizer: boolean },
  table: unknown,
  bound = true
) {
  kith = { bound, table }
  const { linked, organizer } = props
  let view: ReturnType<typeof render> | undefined
  await act(async () => {
    view = render(
      <GameKithRow gameId="g1" campaignId={linked ? 'c1' : null} organizer={organizer} canWrite />
    )
  })
  if (view === undefined) throw new Error('not rendered')
  return view
}

describe('a Game’s Kith table', () => {
  test('an unlinked Game invites its Organiser to Kith where it is bound, and nobody else', async () => {
    const mine = await renderRow({ linked: false, organizer: true }, null)
    expect(mine.container.querySelector('st-managed-by')).not.toBeNull()
    mine.unmount()
    const theirs = await renderRow({ linked: false, organizer: false }, null)
    expect(theirs.container.innerHTML).toBe('')
    theirs.unmount()
    const unbound = await renderRow({ linked: false, organizer: true }, null, false)
    expect(unbound.container.innerHTML).toBe('')
  })

  test('a linked Game shows the table, its next session and tally, and the member’s answer', async () => {
    const view = await renderRow({ linked: true, organizer: false }, TABLE)
    const panel = view.container.querySelector('st-managed-panel') as HTMLElement & {
      heading: string
      href: string
      datetime: string
    }
    expect(panel.heading).toBe('The Hollow Crown')
    expect(panel.href).toBe('https://kith.town/table/campaign/c1')
    expect(panel.datetime).toBe('2027-01-15T19:00:00.000Z')
    expect(panel.textContent).toContain('2 in, 1 maybe, 0 out')
    const answers = view.getByRole('group', { name: 'Your answer for Session 4' })
    const maybe = within(answers).getByRole('button', { name: 'Maybe' })
    expect(maybe.getAttribute('aria-pressed')).toBe('true')
    await act(async () => {
      fireEvent.click(within(answers).getByRole('button', { name: 'In' }))
    })
    expect(calls).toContainEqual({
      name: 'games.kithAnswer',
      args: { gameId: 'g1', sessionId: 's1', intent: 'in' },
    })
  })

  test('nothing while Kith is unread or unreachable: the Game plays on', async () => {
    const view = await renderRow({ linked: true, organizer: true }, null)
    expect(view.container.innerHTML).toBe('')
  })
})
