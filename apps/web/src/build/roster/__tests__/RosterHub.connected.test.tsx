import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from 'bun:test'
import { act, fireEvent, render, screen, within } from '@testing-library/react'

/**
 * The Training Bay at `/`, signed in, end to end through the real `Roster`.
 *
 * What these pin:
 *
 *  - the Training Bay lists everything you own and nothing else: a unit in a
 *    Game stays in it, a `GAME | name` relation chip (its tag, never a filter)
 *    opening the Game's page in Play; a unit in no Game has no Game chip at all
 *  - a crawler in a Game you mediate says so
 *  - "Move to a Game…" moves the same record into a Game, and back out again
 *    behind a confirm; it never copies
 *  - a pattern's chips say who can see it and how often it has been built
 *  - the Training Bay is never a Game's page, and has no New Game: both are Play's
 *
 * The finer rules each have their own file: `GameRoster.connected` (rows and
 * their verbs), `GameHub.connected` (sections by role), `NewGameControl.connected`
 * (create / template), `ContainerControls` (the move rules), and
 * `Roster.test` (the signed-out hub, which has no game UI at all).
 *
 * Queries are answered **by name** — see `serverMock.ts`.
 */

import { crawlerFixture, pilotFixture } from '../../../components/__tests__/fixtures'
import type { QueryAnswers } from '../../../components/__tests__/serverMock'
import { installServerMocks, setQueryAnswers } from '../../../components/__tests__/serverMock'

const serverWrites: { name: string; args: Record<string, unknown> }[] = []

// Signed in, a move is the Worker's `entities.move`; record what it sends.
const serverMocks = await installServerMocks({
  call: (name, args) => {
    serverWrites.push({ name, args: args as Record<string, unknown> })
  },
})

const { Roster } = await import('../Roster')
const { SyncProvider } = await import('../../../replica/SyncProvider')
const { hydrateStores } = await import('../../../components/__tests__/hydrateStores')
const { useUnits } = await import('../../../replica/units')
const { usePatterns } = await import('../../../replica/collections')
const { resetSync, setSyncStatus } = await import('../../../replica/sync')
const { resetStores } = await import('../../../replica/__tests__/resetStores')
const { forgetTableState, serveTableState } = await import('../../../replica/tableState')

const GAMES = [
  { _id: 'g1', name: 'Union Crawler #430', mediator: false, tableRunner: false },
  { _id: 'g2', name: 'The Long Haul', mediator: true, tableRunner: true },
]

const GAME_G1 = {
  ...GAMES[0],
  templateOrigin: undefined,
  memberCount: 2,
  crawlerName: null,
  pilotCount: 2,
  mechCount: 0,
}

/** g1 as its room serves it: one pilot of mine, one of a crewmate's. */
const LISTING = {
  pilots: [
    {
      _id: 's-theirs',
      appId: 'a-theirs',
      ownerId: 'u-bly',
      body: { id: 'a-theirs', name: 'Ash' },
    },
    {
      _id: 's-mine',
      appId: 'a-mine',
      ownerId: 'u-me',
      body: { id: 'a-mine', name: 'Roach-Boy' },
    },
  ],
  mechs: [],
  crawlers: [],
  softLinks: [],
}

function answers(over: QueryAnswers = {}): QueryAnswers {
  return {
    'games.listMine': GAMES,
    'games.get': GAME_G1,
    'account.me': { _id: 'u-me', displayName: 'Me' },
    'games.listing': LISTING,
    'crew.vitals': undefined,
    'ops.pending': [],
    'downtime.state': { running: false, stepIndex: null, completedBy: [], upkeepSpent: false },
    'mediator.amMediator': false,
    ...over,
  }
}

beforeAll(hydrateStores)

beforeEach(async () => {
  serverWrites.length = 0
  resetStores()
  forgetTableState()
  // The server's first answer is in.
  useUnits.getState().markArrived(['pilot', 'mech', 'crawler', 'npc', 'softLink'])
  usePatterns.getState().markArrived()
  // In the Training Bay: a pilot and a crawler, adopted as the server sends them.
  setSyncStatus('live')
  await useUnits
    .getState()
    .adopt('pilot', pilotFixture({ id: 'p-shelf', name: 'Mira Cole', gameId: null }))
  await useUnits
    .getState()
    .adopt('crawler', crawlerFixture({ id: 'c-shelf', name: 'Old Hulk', gameId: null }))
  setQueryAnswers(answers())
})

afterEach(() => {
  // Process-global: a leaked signed-in state changes what later files exercise.
  resetSync()
})

afterAll(() => {
  resetStores()
  serverMocks.restore()
})

async function renderHub(): Promise<void> {
  await act(async () => {
    render(
      <SyncProvider>
        <Roster />
      </SyncProvider>
    )
  })
  // The Shelves are a lazy chunk (`Roster`): wait out its pending fallback.
  await settle(() => document.querySelector('[aria-busy="true"]') === null)
}

async function settle(done: () => boolean): Promise<void> {
  for (let i = 0; i < 100 && !done(); i++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5))
    })
  }
}

describe('Training Bay: everything you own', () => {
  test('there is no Showing filter: a unit’s Game is its tag', async () => {
    await renderHub()
    expect(screen.queryByLabelText('Showing')).toBeNull()
  })

  test('a unit in a Game stays, its Game a link that opens it in Play', async () => {
    await useUnits
      .getState()
      .adopt('pilot', pilotFixture({ id: 'p-game', name: 'Roach-Boy', gameId: 'g1' }))
    await renderHub()

    const pilots = screen.getByRole('region', { name: 'Pilots' })
    expect(within(pilots).getByText('Roach-Boy')).toBeTruthy()
    expect(within(pilots).getByText('Mira Cole')).toBeTruthy()
    const games = pilots.querySelectorAll('a[href^="/campaigns/"]')
    expect([...games].map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Union Crawler #430', '/campaigns/g1'],
    ])
    // A unit in no Game leaves the column empty: never "Unassigned".
    expect(within(pilots).queryByText('Unassigned')).toBeNull()
  })

  test('a crawler in a Game you mediate says so', async () => {
    await useUnits
      .getState()
      .adopt('crawler', crawlerFixture({ id: 'c-g2', name: 'Long Hauler', gameId: 'g2' }))
    await renderHub()

    const crawlers = screen.getByRole('region', { name: 'Crawlers' })
    expect(within(crawlers).getByText('The Long Haul')).toBeTruthy()
    expect(within(crawlers).getByText('You mediate')).toBeTruthy()
  })

  test('a pattern says who can see it, and not how often it has been built', async () => {
    await usePatterns.getState().adopt({
      id: 'pat-tow-rig',
      schemaVersion: 1,
      name: 'Tow Rig',
      chassisRef: 'scrapper',
      systems: [],
      modules: [],
      createdAt: '2026-01-01T00:00:00.000Z',
    })
    serveTableState('account', {
      sharing: [
        { appId: 'pat-tow-rig', body: { visibility: 'link', gameName: null, builtCount: 2 } },
      ],
    })
    await renderHub()

    const patterns = screen.getByRole('region', { name: 'Patterns' })
    expect(within(patterns).getByRole('link', { name: 'Tow Rig' })).toBeTruthy()
    expect(within(patterns).getByText('Public (anyone with the link)')).toBeTruthy()
    expect(within(patterns).queryByText('Built twice')).toBeNull()
  })
})

describe('Move to a Game…', () => {
  async function moveMira(to: string) {
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'More for Mira Cole' }))
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitem', { name: 'Move to a Game…' }))
    })
    await act(async () => {
      fireEvent.click(
        within(screen.getByRole('list', { name: 'Where to' })).getByRole('button', { name: to })
      )
    })
  }

  test('moves the same pilot into a Game, with no confirm — and it stays in the Training Bay', async () => {
    await renderHub()
    await moveMira('Union Crawler #430')
    await settle(() => useUnits.getState().get('pilot', 'p-shelf')?.gameId === 'g1')

    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(useUnits.getState().get('pilot', 'p-shelf')?.gameId).toBe('g1')
    expect(useUnits.getState().list('pilot')).toHaveLength(1)
    expect(serverWrites.find((w) => w.name === 'entities.move')?.args).toEqual({
      kind: 'pilot',
      appId: 'p-shelf',
      gameId: 'g1',
    })
    // Still in the Training Bay, now named by its Game.
    const pilots = screen.getByRole('region', { name: 'Pilots' })
    expect(within(pilots).getByText('Mira Cole')).toBeTruthy()
    expect(within(pilots).getByText('Union Crawler #430')).toBeTruthy()
  })

  test('and back out, behind a confirm', async () => {
    await useUnits
      .getState()
      .adopt('pilot', pilotFixture({ id: 'p-shelf', name: 'Mira Cole', gameId: 'g1' }))
    await renderHub()
    await moveMira('Not in a Game')

    const dialog = screen.getByRole('alertdialog')
    expect(useUnits.getState().get('pilot', 'p-shelf')?.gameId).toBe('g1')
    await act(async () => {
      fireEvent.click(within(dialog).getAllByRole('button').at(-1) as HTMLElement)
    })
    await settle(() => useUnits.getState().get('pilot', 'p-shelf')?.gameId === null)

    expect(useUnits.getState().get('pilot', 'p-shelf')?.gameId).toBeNull()
  })
})

describe('a Game’s page is Play’s, not Build’s (ADR-052 §5)', () => {
  test('the Training Bay never shows a Game, and offers no New Game', async () => {
    await renderHub()
    expect(screen.getByRole('heading', { level: 1, name: 'Training Bay' })).toBeTruthy()
    expect(screen.queryByRole('region', { name: 'Crew & seats' })).toBeNull()
    expect(screen.queryByRole('button', { name: '+ New Game' })).toBeNull()
  })
})
