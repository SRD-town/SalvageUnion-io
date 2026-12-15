/**
 * The Cockpit's end column (`PlayCrewSection`, `PlayerTablesAndFeed` over one
 * `usePlaySide`, as `PlayCockpit` stacks them; play.md §7–§9) against
 * its Game room's records: the Crew's presence and attention lines and the sheet
 * they open, the Feed's order and Accept, the Tables' pinned rolls, and every
 * roll's Discord post (`channelBindings.postRoll`, mocked), its failure shown
 * on the Feed. Offline, nothing is offered and a roll says it was not posted.
 *
 * The column is handed a hand-built `Play`: its own reads (`useGameFeed`,
 * the seats, the binding) are what is under test.
 */

import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  jest,
  mock,
  test,
} from 'bun:test'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { PostRollResult } from 'game-domain/games/discord'
import { pilotFixture } from '../../components/__tests__/fixtures'
import { installServerMocks, setQueryAnswers } from '../../components/__tests__/serverMock'
import { acts, closeRooms, openRooms, serveReads } from '../../replica/__tests__/fakeRooms'
import type { SyncStatus } from '../../replica/sync'
import { resetSync, setSyncStatus } from '../../replica/sync'
import type { PlayTarget } from '../play.model'
import type { Play } from '../situation.model'
import type { SheetTarget } from '../useOpenSheet'
import { CREW_HERE, crewAt } from './crewFixture'

let postResult: () => Promise<PostRollResult> = async () => ({
  kind: 'posted',
  channelId: 'c-1',
  messageId: 'm-1',
})
const postRoll = mock((_args: unknown) => postResult())
const presence: { here: ReadonlySet<string> | null } = { here: CREW_HERE }

const serverMocks = await installServerMocks({
  call: (name, args) => (name === 'channelBindings.postRoll' ? postRoll(args) : undefined),
  // Who the Game's room says is here (`useGamePresence`); a test changes it and rerenders.
  also: { '../../play/useGamePresence': () => ({ useGamePresence: () => presence.here }) },
})

const { PlayCrewSection, PlayerTablesAndFeed } = await import('../PlaySideColumn')
const { usePlaySide } = await import('../usePlaySide')

/** The end column as the Cockpit stacks it: the Crew, then the Tables and Feed. */
function SideColumn({ target, play }: { target: PlayTarget; play: Play }) {
  const side = usePlaySide({ target, play })
  return (
    <>
      <PlayCrewSection target={target} play={play} side={side} />
      <PlayerTablesAndFeed target={target} play={play} side={side} />
    </>
  )
}
const { SyncContext } = await import('../../replica/syncContext')
const { ShowSheetContext } = await import('../useOpenSheet')
const { recordPlayRoll, recordPlayChange, clearPlayRolls, reportingRoll } = await import(
  '../playRolls.model'
)
const { hydrateStores } = await import('../../components/__tests__/hydrateStores')

const GAME = 'side-g1'
const BOUND = { channelId: 'c-1', channelName: 'salvage-run', boundAt: 1 }
const NOW = Date.now()

const PROPOSAL = {
  _id: 'p-1',
  entityId: 'bonesaw',
  entityType: 'pilot',
  targetName: 'Bonesaw',
  field: 'currentHP',
  after: 5,
  reason: 'shrapnel',
  ts: NOW - 60_000,
}

/** The Games reads answered, and the Game room's records served, as these reads answer. */
function answers(over: Record<string, unknown> = {}) {
  const all = {
    'games.get': { name: 'Rust Belt Run', organizer: false },
    'changeLog.rolls': [
      {
        _id: 'r-1',
        ts: NOW - 30_000,
        description: 'Mags · Core Mechanic · 20 · Nailed it',
        actorName: 'Mags',
        source: 'play',
      },
    ],
    'changeLog.alerts': [],
    'ops.pending': [PROPOSAL],
    'crew.vitals': crewAt(),
    'account.me': { _id: 'u-me', displayName: 'Me', avatarUrl: null, email: null },
    'games.listing': null,
    'seats.forGame': [],
    'channelBindings.current': BOUND,
    'safety.stopSign': null,
    ...over,
  }
  setQueryAnswers(all)
  serveReads(GAME, all)
}

function playFor(target: PlayTarget, canWrite: boolean): Play {
  const pilot = pilotFixture({
    id: 'bonesaw',
    name: 'Bonesaw',
    callsign: 'Bonesaw',
    gameId: target.gameId,
  })
  return {
    target,
    pilot,
    situation: 'onFoot',
    canWrite,
    readOnly: canWrite ? null : { stamp: 'Offline · read-only', says: 'offline' },
  } as unknown as Play
}

async function renderSide(
  { gameId = GAME, mediator = false }: { gameId?: string | null; mediator?: boolean } = {},
  status: SyncStatus = 'live',
  show: (target: SheetTarget) => void = () => {}
) {
  const canWrite = status === 'live'
  // The replica's writers read the status the screen's context says.
  setSyncStatus(status)
  const target: PlayTarget = {
    pilotId: 'bonesaw',
    gameId,
    gameName: gameId === null ? null : 'Rust Belt Run',
    mediator,
  }
  const tree = () => (
    <SyncContext.Provider
      value={{
        status,
        canWrite,
        outdated: false,
      }}
    >
      <ShowSheetContext.Provider value={show}>
        <SideColumn target={target} play={playFor(target, canWrite)} />
      </ShowSheetContext.Provider>
    </SyncContext.Provider>
  )
  let view: ReturnType<typeof render> | null = null
  await act(async () => {
    view = render(tree())
  })
  /** Render again, as a fresh subscription answer would. */
  return async () => {
    await act(async () => {
      view?.rerender(tree())
    })
  }
}

const feed = () => within(screen.getByRole('list', { name: 'Feed' }))
const feedLines = () =>
  feed()
    .getAllByRole('listitem')
    .map((li) => li.textContent ?? '')

async function roll(rolls: number[]) {
  await act(async () => {
    recordPlayRoll({
      tableName: 'Core Mechanic',
      rolls,
      label: 'Core Mechanic',
      outcome: 'Success',
    })
  })
}

beforeAll(async () => {
  await hydrateStores()
})

beforeEach(() => openRooms(GAME))

afterEach(() => {
  cleanup()
  closeRooms()
  resetSync()
  clearPlayRolls()
  postRoll.mockClear()
  postResult = async () => ({ kind: 'posted', channelId: 'c-1', messageId: 'm-1' })
})

afterAll(() => serverMocks.restore())

describe('the Crew (play.md §7)', () => {
  test('one line per other seat: presence, mount, and the vital that needs looking at', async () => {
    answers()
    await renderSide()
    const crew = within(screen.getByRole('list', { name: 'Crew' }))
    const links = crew.getAllByRole('button', { name: /Open their sheet/ })
    expect(links.map((l) => l.getAttribute('aria-label'))).toEqual([
      'Mags, here, Boarded · Atlas, SP 22, fine, HP 10/10, AP 5/5, SP 22/26, EP 6/6, Heat 0/9. Open their sheet',
      'Rook, here, On foot, Injured, HP 4/10, AP 5/5. Open their sheet',
      'Wren, away, Boarded · Mule, SP 26, fine, HP 10/10, AP 5/5, SP 26/26, EP 6/6, Heat 0/9. Open their sheet',
    ])
    expect(crew.getByText('▲ HP')).toBeTruthy()
    // A crewmate's name is whole (R56, r2 I3): its Mini wraps its chips rather than cut it.
    const pills = [
      ...screen.getByRole('list', { name: 'Crew' }).querySelectorAll('.su-entity-mini__pill'),
    ]
    expect(pills).toHaveLength(3)
    expect(pills.every((pill) => pill.hasAttribute('data-whole-name'))).toBe(true)
    // Presence is a chip on each crewmate's Mini (ruleset §1.3): two here, one away.
    expect(crew.getAllByText('Here')).toHaveLength(2)
    expect(crew.getByText('Away')).toBeTruthy()
    // The away one is dimmed (`data-away`), the two here are not.
    const lines = [...screen.getByRole('list', { name: 'Crew' }).querySelectorAll('li')]
    expect(lines.filter((li) => li.dataset.away === 'true')).toHaveLength(1)
    // On foot is the pair's form (the pilot's Mini, MECH chip), never a chip of its own,
    // so a crewmate's name keeps its room beside their mech's.
    expect(crew.queryByText('On foot')).toBeNull()
    // Each line is a Mini, never a listing Compact.
    expect(document.querySelectorAll('[data-play-list] .su-entity-compact')).toHaveLength(0)
    expect(crew.getAllByRole('listitem').every((li) => li.querySelector('.su-entity-mini'))).toBe(
      true
    )
  })

  test('a crewmate’s board, damage and leaving show live', async () => {
    jest.useFakeTimers()
    jest.setSystemTime(NOW)
    try {
      answers()
      const rerender = await renderSide()
      const label = (name: string) =>
        screen.getByRole('button', { name: new RegExp(`^${name},`) }).getAttribute('aria-label')
      expect(label('Rook')).toBe('Rook, here, On foot, Injured, HP 4/10, AP 5/5. Open their sheet')

      // Rook climbs into Mule, healed; Mags takes a hit. The crew read answers anew.
      const crew = crewAt()
      crew.pilots = crew.pilots.map((p) => {
        if (p.linkId === 'rook') {
          return {
            ...p,
            boarded: true,
            mechId: 'mule',
            currentHP: 10,
            status: { ...p.status, injured: false },
            attention: false,
          }
        }
        if (p.linkId === 'mags') {
          return { ...p, currentHP: 2, status: { ...p.status, injured: true }, attention: true }
        }
        return p
      })
      answers({ 'crew.vitals': crew })
      await rerender()
      expect(label('Rook')).toMatch(
        /^Rook, here, Boarded · Mule, SP 26, fine, HP 10\/10, AP 5\/5, SP 26\/26/
      )
      expect(label('Mags')).toMatch(/^Mags, here, Boarded · Atlas, Injured, HP 2\/10/)
      expect(screen.getByText('▲ HP')).toBeTruthy()

      // Rook closes the tab: the room says so, and Rook turns away.
      presence.here = new Set(['u-bonesaw', 'u-mags'])
      await rerender()
      expect(label('Rook')).toMatch(/^Rook, away, Boarded · Mule, SP 26, fine/)
      expect(label('Mags')).toMatch(/^Mags, here,/)
    } finally {
      presence.here = CREW_HERE
      jest.useRealTimers()
    }
  })

  test('tapping a crewmate puts their pilot’s sheet on the screen (play.md §18)', async () => {
    answers()
    const shown: SheetTarget[] = []
    await renderSide({}, 'live', (t) => shown.push(t))
    const mags = screen.getByRole('button', { name: /^Mags, here/ })
    await act(async () => mags.click())
    expect(shown).toEqual([{ kind: 'pilot', id: expect.any(String), name: 'Mags' }])
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  test('Up now: the Mediator’s marker names the crewmate, or says it is you', async () => {
    answers({ 'scenes.current': { conditions: [], hours: 0, upNow: 'mags' } })
    await renderSide()
    // Said, never drawn above the first card (r4 B3): the mark is on Mags's own card.
    expect(screen.getByText('Up now · Mags').className).toBe('su-sr-only')
    const crew = within(screen.getByRole('list', { name: 'Crew' }))
    expect(
      within(crew.getByRole('button', { name: /^Mags, / }).closest('li') as HTMLElement).getByText(
        'Up now'
      )
    ).toBeTruthy()
    expect(crew.getAllByText('Up now')).toHaveLength(1)
    expect(
      crew.getByRole('button', {
        name: 'Mags, here, Boarded · Atlas, SP 22, fine, HP 10/10, AP 5/5, SP 22/26, EP 6/6, Heat 0/9, Up now. Open their sheet',
      })
    ).toBeTruthy()
    cleanup()
    answers({ 'scenes.current': { conditions: [], hours: 0, upNow: 'bonesaw' } })
    await renderSide()
    expect(screen.getByText('Up now · You')).toBeTruthy()
    cleanup()
    answers()
    await renderSide()
    expect(screen.queryByText(/^Up now/)).toBeNull()
  })

  test('solo has no Crew', async () => {
    answers()
    await renderSide({ gameId: null })
    expect(screen.queryByRole('heading', { name: 'Crew' })).toBeNull()
  })
})

describe('the Feed (play.md §8)', () => {
  test('the proposal awaiting my answer first, then newest first', async () => {
    answers()
    await renderSide()
    await roll([14])
    expect(feedLines()).toEqual([
      expect.stringContaining('Mediator proposes Bonesaw HP → 5'),
      expect.stringContaining('You · Core Mechanic · 14 · Success'),
      expect.stringContaining('Mags · Core Mechanic · 20 · Nailed it'),
    ])
  })

  test('Accept applies the proposal; the table’s own line says it, so this screen adds none (r3 A5)', async () => {
    answers()
    await renderSide()
    await act(async () => {
      feed().getByRole('button', { name: 'Accept: Mediator proposes Bonesaw HP → 5' }).click()
    })
    await waitFor(() =>
      expect(acts).toEqual([{ gameId: GAME, name: 'ops.accept', args: { opId: 'p-1' } }])
    )
    expect(feedLines().some((line) => line.includes('Applied'))).toBe(false)
  })

  test('solo shows only my own', async () => {
    answers()
    await renderSide({ gameId: null })
    await roll([9])
    expect(feedLines()).toEqual([expect.stringContaining('You · Core Mechanic · 9 · Success')])
  })
})

describe('Discord (play.md §9)', () => {
  test('a roll posts to the bound channel, and its line says Posted', async () => {
    answers()
    await renderSide()
    await roll([14])
    expect(postRoll).toHaveBeenCalledTimes(1)
    expect(postRoll.mock.calls[0]?.[0]).toEqual({
      gameId: GAME,
      pilotId: 'bonesaw',
      roll: { tableName: 'Core Mechanic', rolls: [14] },
    })
    await waitFor(() => expect(feed().getByText('Posted')).toBeTruthy())
  })

  test('a roll the Actions column makes (reportingRoll) reaches the Feed, the log and Discord', async () => {
    answers()
    await renderSide()
    await act(async () => {
      // As the Actions column's dice do: read, then recorded once with its band.
      reportingRoll(
        () => 14,
        'Core Mechanic',
        () => ({ label: '120mm Cannon' })
      )(20)
      await Promise.resolve()
    })
    expect(postRoll).toHaveBeenCalledTimes(1)
    expect(postRoll.mock.calls[0]?.[0]).toMatchObject({
      roll: { tableName: 'Core Mechanic', rolls: [14] },
    })
    expect(feedLines().some((line) => line.startsWith('You · 120mm Cannon · 14 · Success'))).toBe(
      true
    )
  })

  test('an applied change (a Vent) lands on the Feed and is never posted', async () => {
    answers()
    await renderSide()
    await act(async () => {
      recordPlayChange('Vent · Heat 6→0, Vulnerable')
    })
    // My own line carries its time, as the table's do (r5 A9).
    expect(feedLines().some((line) => line.startsWith('You · Vent · Heat 6→0, Vulnerable'))).toBe(
      true
    )
    const vent = feed()
      .getAllByRole('listitem')
      .find((li) => li.textContent?.startsWith('You · Vent'))
    expect(vent?.querySelector('time')).not.toBeNull()
    expect(postRoll).not.toHaveBeenCalled()
  })

  test('a failed post is shown on the Feed, never silent, with Try again', async () => {
    answers()
    postResult = async () => ({
      kind: 'failed',
      channelId: 'c-1',
      message: 'The Discord bot could not be reached.',
    })
    await renderSide()
    await roll([14])
    await waitFor(() =>
      expect(feed().getByRole('alert').textContent).toBe(
        'Not posted to Discord: The Discord bot could not be reached.'
      )
    )
    postResult = async () => ({ kind: 'posted', channelId: 'c-1', messageId: 'm-2' })
    await act(async () => {
      feed().getByRole('button', { name: 'Try again Core Mechanic to Discord' }).click()
    })
    expect(postRoll).toHaveBeenCalledTimes(2)
    await waitFor(() => expect(feed().getByText('Posted')).toBeTruthy())
  })

  test('a post that throws is shown too', async () => {
    answers()
    postResult = async () => {
      throw new Error('boom')
    }
    await renderSide()
    await roll([14])
    await waitFor(() =>
      expect(feed().getByRole('alert').textContent).toBe(
        'Not posted to Discord: The roll did not reach Discord.'
      )
    )
  })

  test('there is no opt-in: the Tables say where rolls post, and none is a checkbox', async () => {
    answers()
    await renderSide()
    expect(screen.getByText('Rolls post to #salvage-run')).toBeTruthy()
    expect(screen.queryByRole('checkbox', { name: /Post rolls/ })).toBeNull()
  })

  test('the Mediator’s rolls post too', async () => {
    answers()
    await renderSide({ mediator: true })
    await roll([3])
    expect(postRoll).toHaveBeenCalledTimes(1)
  })

  test('nothing bound: the Tables say rolls stay at the table; nothing is sent', async () => {
    answers({ 'channelBindings.current': null })
    await renderSide()
    // A player cannot bind a Game's channel: told who can, offered no control.
    expect(screen.getByText('None bound: the Mediator connects one')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Set up a Discord channel' })).toBeNull()
    await roll([3])
    expect(postRoll).not.toHaveBeenCalled()
  })

  test('solo, nothing bound: no channel hint, for there is no channel button to follow (SB-28)', async () => {
    answers({ 'channelBindings.current': null })
    await renderSide({ gameId: null })
    expect(screen.queryByText(/No channel is bound yet/)).toBeNull()
  })

  test('nothing bound, the Mediator’s: the row sets one up, with the bot’s link and the command', async () => {
    answers({ 'channelBindings.current': null })
    await renderSide({ mediator: true })
    expect(screen.getByText('None bound: rolls stay at the table')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Set up a Discord channel' }))
    const dialog = within(await screen.findByRole('dialog'))
    expect(
      dialog.getByRole('link', { name: 'Add the bot to your server' }).getAttribute('href')
    ).toContain('discord.com/oauth2/authorize')
    expect(dialog.getByRole('button', { name: 'Copy /su bind' })).toBeTruthy()
  })
})

describe('the Tables (play.md §8)', () => {
  test('a pinned table opens and its roll lands on the Feed and in Discord', async () => {
    answers()
    await renderSide()
    // A list of roll table Minis, one a line; the open one is the pressed toggle.
    const pins = within(screen.getByRole('list', { name: 'Pinned tables' }))
    expect(pins.getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual([
      'Core Mechanic',
      'Critical Damage',
      'Reactor Overload',
      'Critical Injury',
      'Group Initiative',
    ])
    const damage = pins.getByRole('button', { name: 'Critical Damage' })
    expect(damage.getAttribute('aria-pressed')).toBe('false')
    await act(async () => damage.click())
    expect(damage.getAttribute('aria-pressed')).toBe('true')
    const rollButton = await screen.findByRole('button', {
      name: /Roll the die on Critical Damage/,
    })
    await act(async () => rollButton.click())
    await waitFor(() => expect(feed().getByText(/^You · Critical Damage · \d+ · /)).toBeTruthy())
    expect(postRoll).toHaveBeenCalledTimes(1)
  })

  test('Find lists every other table by name', async () => {
    answers()
    await renderSide()
    const find = screen.getByRole('searchbox', { name: 'Roll a table' })
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
      setter?.call(find, 'rumour')
      find.dispatchEvent(new Event('input', { bubbles: true }))
    })
    const found = within(screen.getByRole('list', { name: 'Tables found' }))
    expect(found.getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toContain(
      'Rumour'
    )
  })
})

describe('read-only (play.md §7)', () => {
  test('offline: Accept is withdrawn and a roll is held, Not sent yet (r5 A6)', async () => {
    answers()
    await renderSide({}, 'offline')
    expect(
      (
        feed().getByRole('button', {
          name: 'Accept: Mediator proposes Bonesaw HP → 5',
        }) as HTMLButtonElement
      ).disabled
    ).toBe(true)
    await roll([14])
    expect(postRoll).not.toHaveBeenCalled()
    expect(feed().getByText('Not sent yet')).toBeTruthy()
    // Nothing failed, and Discord is not what it waits on.
    expect(feed().queryByRole('alert')).toBeNull()
    const retry = feed().getByRole('button', {
      name: 'Try again: send Core Mechanic to the table',
    }) as HTMLButtonElement
    expect(retry.disabled).toBe(true)
  })

  test('a held roll is sent when the connection returns (r5 A6)', async () => {
    answers()
    const target: PlayTarget = {
      pilotId: 'bonesaw',
      gameId: GAME,
      gameName: 'Rust Belt Run',
      mediator: false,
    }
    const tree = (live: boolean) => (
      <SyncContext.Provider
        value={{ status: live ? 'live' : 'offline', canWrite: live, outdated: false }}
      >
        <SideColumn target={target} play={playFor(target, live)} />
      </SyncContext.Provider>
    )
    let view: ReturnType<typeof render> | null = null
    await act(async () => {
      view = render(tree(false))
    })
    await roll([14])
    expect(feed().getByText('Not sent yet')).toBeTruthy()
    await act(async () => {
      view?.rerender(tree(true))
      // As `SyncProvider` does, after the screen's own effects.
      setSyncStatus('live')
    })
    expect(postRoll).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(feed().getByText('Posted')).toBeTruthy())
    expect(feed().queryByText('Not sent yet')).toBeNull()
  })
})
