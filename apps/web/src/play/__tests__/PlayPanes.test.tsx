/**
 * Play below `lg` for the player (play.md §11, ADR-063): `PlayCockpit` on a
 * 390px phone over a stand-in `Play` (`useHarnessPlay`, in place of
 * `usePlaySituation`).
 *
 *  - The tabs: Act, Crew, Feed, Rules, in that order (Crew a Game's only, r8 A5);
 *    a switch opens one pane and keeps the others mounted, hidden. Units has
 *    no tab: the bar's ⋯ opens its pane.
 *  - Pinned above every tab, per Situation: on foot the pilot's HP and AP,
 *    Boarded the mech's SP, EP and Heat too, in Downtime nothing.
 *  - The Situation is the bar's ⋯: On foot, Board, Downtime, Table mode.
 *  - Resolve stays inline in Act: Use opens the action's Compact in place, and a
 *    full turn (Activate, Roll, Apply) never leaves the tab.
 *  - A Downtime step is played on Act: the track, the step box, Apply.
 *
 * Uses toBeTruthy() not toBeInTheDocument() (jest-dom's matchers are not on
 * bun:test's expect).
 */

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from 'bun:test'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import type { Mech } from 'game-domain/schemas/mech'
import type { Pilot } from 'game-domain/schemas/pilot'
import { getEntitySlug, SalvageUnionReference } from 'salvageunion-reference'
import { mechFixture, pilotFixture } from '../../components/__tests__/fixtures'
import { installServerMocks, setQueryAnswers } from '../../components/__tests__/serverMock'
import { tabRow } from '../../components/__tests__/tabRow'
import { resolveSystem } from '../../lib/rules/mechItems'
import type { Situation } from '../situation.model'
import { mechStats } from '../unitStats.model'
import { narrowViewport } from './narrowViewport'
import { stubStore } from './stubStore'

/** The screen under test: its Situation, solo or in a Game, its Downtime step. */
type Screen = { situation: Situation; solo?: boolean; stepIndex?: number }
let current: Screen = { situation: 'onFoot' }

// Module scope, before the imports below — see `serverMock.ts`. The side's
// reads (`usePlaySide`) and the Units' (`usePlayUnits`): nothing bound, no
// crew read yet, nothing on the Game's log.
const serverMocks = await installServerMocks({
  also: {
    '../../play/usePlaySituation': () => ({ usePlaySituation: () => useScreenPlay() }),
  },
})
setQueryAnswers({
  'account.me': null,
  'seats.forGame': [],
  'games.listing': null,
  'channelBindings.current': null,
  'safety.stopSign': null,
  'games.get': null,
  'changeLog.rolls': [],
  'changeLog.alerts': [],
  'ops.pending': [],
  'crew.vitals': null,
  'seats.solo': null,
})

const { hydrateStores } = await import('../../components/__tests__/hydrateStores')
const { rollFourteen, useHarnessPlay } = await import('./playActionsHarness')
const { PlayCockpit } = await import('../PlayCockpit')
const { PLAYER_TABS, mediatorPanes, pinnedUnits, playerPanes, playerPhonePanes } = await import(
  '../playPanes.model'
)

/** A system with an action that rolls: the turn's action. */
let system = ''
let actionName = ''

beforeAll(async () => {
  await hydrateStores()
  for (const sys of SalvageUnionReference.Systems.all()) {
    const resolved = resolveSystem(getEntitySlug(sys))
    const acts = resolved ? (SalvageUnionReference.resolveActions(resolved) ?? []) : []
    const hit = acts.find((a) => !a.hidden && a.actionType !== 'DownTime')
    if (hit) {
      system = getEntitySlug(sys)
      actionName = hit.name
      break
    }
  }
})

afterAll(() => serverMocks.restore())

let restoreViewport = () => {}
beforeEach(() => {
  restoreViewport = narrowViewport()
})
afterEach(() => restoreViewport())

function makePilot(): Pilot {
  return pilotFixture({
    id: 'p-phone',
    name: 'Bonesaw',
    callsign: 'Bonesaw',
    currentHP: 7,
    currentAP: 3,
  })
}

function makeMech(): Mech {
  return mechFixture({
    id: 'm-phone',
    name: 'Buzzard',
    chassisRef: 'unknown-chassis',
    systems: [system],
    currentSP: 4,
    currentEP: 4,
    currentHeat: 3,
  })
}

/** What the stand-in `Play` was asked to do. */
const writes: { name: string; args?: unknown }[] = []
beforeEach(() => {
  writes.length = 0
})

/** The stand-in `Play` for `current`, as `usePlaySituation` would answer. */
function useScreenPlay() {
  const { situation, solo = false, stepIndex = 0 } = current
  return useHarnessPlay({
    pilot: makePilot(),
    mech: makeMech(),
    situation,
    gameId: solo ? null : 'g-phone',
    writes,
    downtime: { stepIndex },
  })
}

async function renderPhone(screenProps: Screen) {
  current = screenProps
  const { solo = false } = screenProps
  const target = {
    pilotId: 'p-phone',
    gameId: solo ? null : 'g-phone',
    gameName: solo ? null : 'The Rust Belt Run',
    mediator: false,
  }
  await act(async () => {
    render(
      <PlayCockpit
        target={target}
        actions={{ store: stubStore(makePilot(), makeMech()).store, rollFor: rollFourteen }}
      />
    )
  })
}

async function click(el: Element) {
  await act(async () => {
    fireEvent.click(el)
  })
}

const tab = (name: string) => within(tabRow('Play')).getByRole('tab', { name })

/** The open pane: the one tabpanel not hidden. */
function openPanel(): HTMLElement {
  const open = screen
    .getAllByRole('tabpanel')
    .filter((p) => !p.hidden && !p.hasAttribute('data-live-shut'))
  expect(open).toHaveLength(1)
  return open[0] as HTMLElement
}

/** The pinned cells' labels, in order: "HP", "AP", "SP", … */
function pinned(): string[] {
  const section = screen.queryByRole('region', { name: 'Pinned vitals' })
  if (section === null) return []
  return within(section)
    .getAllByRole('button', { name: /\. Change$/ })
    .map((cell) => cell.querySelector('.su-phone-glance__label')?.textContent ?? '')
}

/** The bar's ⋯, opened. */
async function openMore() {
  await click(within(screen.getByRole('banner')).getByRole('button', { name: 'More' }))
}

describe('the model', () => {
  test('the player’s panes in reading order, their tabs in a fixed order; solo has no Crew', () => {
    expect(playerPanes(false).map((p) => [p.label, p.column])).toEqual([
      ['Units', 'start'],
      ['Act', 'centre'],
      ['Crew', 'end'],
      ['Rolls', 'end'],
    ])
    expect(PLAYER_TABS).toEqual(['act', 'crew', 'feed', 'rules'])
    expect(playerPanes(true).map((p) => p.label)).toEqual(['Units', 'Act', 'Rolls'])
    // Below `lg` the Feed is a tab of its own, the roll tables under Rules (r8 A5).
    expect(playerPhonePanes(false, null).map((p) => p.label)).toEqual([
      'Units',
      'Act',
      'Crew',
      'Feed',
      'Rules',
    ])
  })

  test('the pane with a proposal waiting wears the dot', () => {
    const dotted = (waiting: 'feed' | null) =>
      playerPhonePanes(false, waiting)
        .filter((p) => p.dot)
        .map((p) => p.value)
    expect(dotted('feed')).toEqual(['feed'])
    expect(dotted(null)).toEqual([])
  })

  test('the Mediator’s four, Propose docked; in Downtime the second says so, in its place', () => {
    expect(mediatorPanes(false).map((p) => [p.label, p.column, p.dock ?? false])).toEqual([
      ['Table', 'start', false],
      ['Opposition', 'centre', false],
      ['Rolls', 'end', false],
      ['Propose', 'end', true],
    ])
    // From `lg` the Plan (r6 B7) and the Rules stand beside the board, under the Rolls and above the dock.
    expect(mediatorPanes(false, true).map((p) => [p.value, p.column])).toEqual([
      ['table', 'start'],
      ['opposition', 'centre'],
      ['tables', 'end'],
      ['plan', 'end'],
      ['rules', 'end'],
      ['propose', 'end'],
    ])
    expect(mediatorPanes(true).map((t) => [t.value, t.label])).toEqual([
      ['table', 'Table'],
      ['opposition', 'Downtime'],
      ['tables', 'Rolls'],
      ['propose', 'Propose'],
    ])
  })

  test('pinned per Situation: on foot the pilot, Boarded the mech too, Downtime nothing', () => {
    const args = {
      pilot: makePilot(),
      crawler: null,
      boardedMech: makeMech(),
      activeEffects: [],
    }
    const onFoot = pinnedUnits({ ...args, situation: 'onFoot' })
    expect(onFoot.map((u) => [u.name, u.vitals.map((v) => v.label)])).toEqual([
      ['Bonesaw', ['HP', 'AP']],
    ])
    expect(onFoot[0]?.vitals.map((v) => v.value)).toEqual([7, 3])
    const boarded = pinnedUnits({ ...args, situation: 'boarded' })
    expect(boarded.map((u) => [u.name, u.vitals.map((v) => v.label)])).toEqual([
      ['Bonesaw', ['HP', 'AP']],
      ['Buzzard', ['SP', 'EP', 'Heat']],
    ])
    // The mech's numbers are the Units box's (`mechStats`), its maxima included.
    const s = mechStats(args.boardedMech, args.pilot.abilities, [])
    expect(boarded[1]?.vitals).toEqual([
      { label: 'SP', value: s.sp, max: s.maxSP },
      { label: 'EP', value: s.ep, max: s.maxEP },
      { label: 'Heat', value: s.heat, max: s.maxHeat },
    ])
    // r4 A10 (SB4-18): Downtime keeps the pilot's numbers, and the mech its steps restore.
    expect(pinnedUnits({ ...args, situation: 'downtime' }).map((u) => u.kind)).toEqual(['pilot'])
    expect(
      pinnedUnits({ ...args, situation: 'downtime', downtimeMech: args.boardedMech }).map((u) =>
        u.vitals.map((v) => v.label)
      )
    ).toEqual([
      ['HP', 'AP'],
      ['SP', 'EP', 'Heat'],
    ])
    // Boarded with no mech in the store yet: the pilot alone.
    expect(pinnedUnits({ ...args, boardedMech: null, situation: 'boarded' })).toHaveLength(1)
  })
})

describe('the tabs', () => {
  test('Act, Crew, Feed, Rules along the foot; Act opens first (r8 A5)', async () => {
    await renderPhone({ situation: 'boarded' })
    const tabs = within(tabRow('Play')).getAllByRole('tab')
    expect(tabs.map((t) => t.textContent)).toEqual(['Act', 'Crew', 'Feed', 'Rules'])
    expect(tab('Act').getAttribute('aria-selected')).toBe('true')
    expect(within(openPanel()).getByRole('group', { name: 'Filter actions by type' })).toBeTruthy()
  })

  test('a tab opens its pane; the others stay mounted, hidden', async () => {
    await renderPhone({ situation: 'boarded' })
    await click(tab('Feed'))
    expect(tab('Feed').getAttribute('aria-selected')).toBe('true')
    expect(
      within(openPanel())
        .getAllByRole('heading', { level: 2 })
        .map((h) => h.textContent)
    ).toEqual(['Feed'])
    // The Act panel is still there, hidden: its filters survive.
    expect(screen.getAllByRole('tabpanel', { hidden: true })).toHaveLength(5)

    await click(tab('Crew'))
    expect(within(openPanel()).getByRole('heading', { name: 'Crew' })).toBeTruthy()

    await click(tab('Rules'))
    expect(tab('Rules').getAttribute('aria-selected')).toBe('true')
    expect(openPanel().id).toMatch(/-pane-rules$/)
    // The roll tables head the Rules (r8 A5).
    expect(within(openPanel()).getAllByRole('heading', { level: 2 })[0]?.textContent).toBe('Rolls')

    await click(tab('Act'))
    expect(within(openPanel()).getByRole('group', { name: 'Filter actions by type' })).toBeTruthy()
  })

  test('Units has no tab: the bar’s ⋯ opens its pane, and a tab leaves it', async () => {
    await renderPhone({ situation: 'boarded' })
    expect(screen.queryByRole('tab', { name: 'Units' })).toBeNull()
    await openMore()
    await click(await screen.findByRole('menuitem', { name: 'Units' }))
    expect(within(openPanel()).getByRole('heading', { name: 'Units' })).toBeTruthy()
    await click(tab('Act'))
    expect(within(openPanel()).getByRole('group', { name: 'Filter actions by type' })).toBeTruthy()
    // Tabless, the pane closes back to Act from its own ×.
    await openMore()
    await click(await screen.findByRole('menuitem', { name: 'Units' }))
    await click(within(openPanel()).getByRole('button', { name: 'Close Units' }))
    expect(tab('Act').getAttribute('aria-selected')).toBe('true')
  })

  test('solo: no Crew tab', async () => {
    await renderPhone({ situation: 'onFoot', solo: true })
    const tabs = within(tabRow('Play')).getAllByRole('tab')
    expect(tabs.map((t) => t.textContent)).toEqual(['Act', 'Feed', 'Rules'])
  })
})

describe('pinned above every pane', () => {
  test('on foot: the pilot’s HP and AP', async () => {
    await renderPhone({ situation: 'onFoot' })
    expect(pinned()).toEqual(['HP', 'AP'])
    expect(screen.getByRole('button', { name: 'Bonesaw HP 7 of 10. Change' })).toBeTruthy()
  })

  test('Boarded: the mech’s SP, EP and Heat too, and the band says who is in what', async () => {
    await renderPhone({ situation: 'boarded' })
    expect(pinned()).toEqual(['HP', 'AP', 'SP', 'EP', 'Heat'])
    const bar = within(screen.getByRole('banner'))
    expect(bar.getByRole('heading', { level: 1 }).textContent).toBe('Bonesaw in Buzzard')
    expect(bar.getByText(/Boarded/)).toBeTruthy()
  })

  // r4 A10 (SB4-18): Downtime on a phone hid every number and the switch behind ⋯.
  test('in Downtime the numbers stay pinned, with the Situation switch under them', async () => {
    await renderPhone({ situation: 'downtime', solo: true })
    expect(pinned().slice(0, 2)).toEqual(['HP', 'AP'])
    const vitals = screen.getByRole('region', { name: 'Pinned vitals' })
    const situation = screen.getByRole('group', { name: 'Situation' })
    expect(vitals.closest('[role="tabpanel"]')).toBeNull()
    expect(situation.closest('.su-play-frame__pinned')).toBe(
      vitals.closest('.su-play-frame__pinned')
    )
    expect(
      within(situation).getByRole('button', { name: 'Downtime' }).getAttribute('aria-pressed')
    ).toBe('true')
  })

  test('the pinned row sits outside every pane, so it shows on each tab', async () => {
    await renderPhone({ situation: 'boarded' })
    const section = screen.getByRole('region', { name: 'Pinned vitals' })
    expect(section.closest('[role="tabpanel"]')).toBeNull()
    await click(tab('Feed'))
    expect(screen.getByRole('region', { name: 'Pinned vitals' })).toBe(section)
  })
})

describe('the Situation, in the bar’s ⋯', () => {
  // r5 A15 (SB5-10): boarded on a phone, the switch was gone, its moves only in ⋯.
  test('boarded on a phone the switch stays pinned; On foot, Board, Downtime and Table mode are rows too', async () => {
    await renderPhone({ situation: 'boarded' })
    const situation = screen.getByRole('group', { name: 'Situation' })
    expect(situation.closest('.su-play-frame__pinned')).not.toBeNull()
    expect(within(situation).getByRole('button', { name: 'On foot' })).toBeTruthy()
    expect(within(situation).getByRole('button', { name: /^Downtime/ })).toBeTruthy()
    await openMore()
    expect(await screen.findByRole('menuitem', { name: /^On foot/ })).toBeTruthy()
    // The row that is so now says so.
    expect(screen.getByRole('menuitem', { name: /Board Buzzard.*Now/ })).toBeTruthy()
    expect(screen.getByRole('menuitem', { name: /^Downtime/ })).toBeTruthy()
    // Table mode says what it is (SB4-08).
    expect(
      screen.getByRole('menuitem', { name: /^Table mode.*One big roll and your vitals/ })
    ).toBeTruthy()
  })

  test('solo, the Downtime row starts Downtime', async () => {
    await renderPhone({ situation: 'onFoot', solo: true })
    await openMore()
    await click(await screen.findByRole('menuitem', { name: /^Downtime/ }))
    expect(writes).toEqual([{ name: 'startDowntime' }])
  })
})

describe('Act: the action resolves as the Moment, in the Act pane', () => {
  test('Use lifts the action out of the list onto the Moment, the list a tap away', async () => {
    await renderPhone({ situation: 'boarded' })
    await click(screen.getByRole('button', { name: `Use ${actionName}` }))
    const panel = openPanel()
    const row = within(panel)
      .getByRole('button', { name: `Cancel ${actionName}` })
      .closest('[data-play-moment]') as HTMLElement
    expect(row.querySelector('[data-open]')).toBeTruthy()
    expect(within(row).getByRole('button', { name: 'Roll the die on Core Mechanic' })).toBeTruthy()
    expect(tab('Act').getAttribute('aria-selected')).toBe('true')
    // The list is behind it, a tap away; the beat waits, its step kept.
    expect(within(panel).queryByRole('heading', { name: 'Turn' })).toBeNull()
    await click(within(row).getByRole('button', { name: 'Back to List' }))
    expect(panel.querySelector('[data-play-moment]')).toBeNull()
    await click(within(panel).getByRole('button', { name: `Back to ${actionName}` }))
    expect(within(panel).getByRole('button', { name: `Cancel ${actionName}` })).toBeTruthy()
  })

  test('a full turn: Activate, Roll and Apply, all on the Moment, never leaving Act', async () => {
    await renderPhone({ situation: 'boarded' })
    await click(screen.getByRole('button', { name: `Use ${actionName}` }))
    const row = () =>
      document.querySelector('[data-play-moment], li.su-play-act[data-done]') as HTMLElement
    // An action with a cost has Activate; a free one is Roll alone (r4 A2).
    const activate = within(row()).queryByRole('button', { name: /^Activate/ })
    if (activate) await click(activate)
    await click(within(row()).getByRole('button', { name: 'Roll the die on Core Mechanic' }))
    expect(row().querySelector('.su-roll__tag')?.textContent).toBe('Rolled 14')
    // Once anything is done with it, its close reads Done: closing undoes nothing.
    // A Success writes nothing to a unit: no Apply, Done finishes it (r6 A5).
    expect(within(row()).queryByRole('button', { name: /^Apply/ })).toBeNull()
    await click(within(row()).getByRole('button', { name: `Done with ${actionName}` }))
    // The finished action closed itself back into the list and says what it came to.
    expect(row().matches('li')).toBe(true)
    expect(within(row()).getByRole('status').textContent).toBe('Rolled 14 · Success')
    expect(within(row()).getByRole('button', { name: `Use ${actionName}` })).toBeTruthy()
    expect(tab('Act').getAttribute('aria-selected')).toBe('true')
    expect(openPanel().contains(row())).toBe(true)
  })

  test('a Downtime step on Act: the track, the step box and Apply & mark done', async () => {
    // Solo, on Restore your Mech & Pilot: the step box lists what it restores.
    await renderPhone({ situation: 'downtime', solo: true, stepIndex: 2 })
    const panel = within(openPanel())
    expect(panel.getByRole('list', { name: 'Downtime steps' })).toBeTruthy()
    const apply = panel.getByRole('button', { name: /^Apply/ })
    await click(apply)
    expect(panel.getByRole('button', { name: /^Next: Step \d+$/ })).toBeTruthy()
  })
})

describe('table mode', () => {
  test('its one screen in place of the tabs, which stay mounted; nothing stays pinned', async () => {
    localStorage.setItem('su:play-table-mode', 'on')
    const { resetTableMode } = await import('../useTableMode')
    resetTableMode()
    try {
      await renderPhone({ situation: 'boarded' })
      const table = screen.getByRole('region', { name: 'Table mode' })
      expect(table.closest('[role="tabpanel"]')).toBeNull()
      expect(screen.getByRole('button', { name: 'Roll the die' })).toBeTruthy()
      expect(screen.getByRole('list', { name: 'Buzzard’s vitals' })).toBeTruthy()
      expect(screen.queryByRole('region', { name: 'Pinned vitals' })).toBeNull()
      expect(screen.getAllByRole('tabpanel', { hidden: true })).toHaveLength(5)
    } finally {
      localStorage.removeItem('su:play-table-mode')
      resetTableMode()
    }
  })
})
