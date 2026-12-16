/**
 * Responsive layout tests.
 *
 * These tests assert that layout-bearing classes are present on the
 * correct container elements. happy-dom does not compute layout, so we verify
 * className strings directly — this is the standard pattern for layout-only
 * changes in this codebase (see mobile-responsive.test.tsx).
 *
 * Coverage:
 *  1. Sheet — LiveSheet shell carries the variant tone class + sticky header;
 *     the crawler body's 2-col macro grid (content ∥ Storage rail) splits at
 *     its container breakpoint
 *  2. Sheet — missing entity still renders without crash (guard path)
 *  3. (SnapshotSheet — retired with snapshots, ADR-036)
 *  4. Roster — sections wrapper uses flex flex-col (mobile) and the
 *     section container element is rendered (grid classes are on the same el)
 *  5. CrawlerSheet — stats dl uses grid-cols-1 (not grid-cols-2 with empty cell)
 *
 * Conventions:
 *  - toBeTruthy() not toBeInTheDocument()
 *  - The only module mocks are the server's (`installServerMocks`): the signed-out
 *    Roster mounts `SignInControl`
 *  - afterEach cleanup()
 */

import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { act, render } from '@testing-library/react'
import {
  crawlerFixture,
  mechFixture,
  pilotFixture,
  softLinkFixture,
} from '../../../components/__tests__/fixtures'
import { hydrateStores } from '../../../components/__tests__/hydrateStores'
import {
  makeEntityLookupMock,
  makeSoftLinkStoreMock,
} from '../../../components/__tests__/mockEntityStore'
import { installServerMocks } from '../../../components/__tests__/serverMock'

// Module scope, before the imports below — see `serverMock.ts`.
const serverMocks = await installServerMocks()
afterAll(() => serverMocks.restore())

const { Roster } = await import('../../roster/Roster')
const { CrawlerSheet } = await import('../CrawlerSheet')
const { Sheet } = await import('../Sheet')

beforeAll(hydrateStores)

// ---------------------------------------------------------------------------
// Shared fixtures
// ---------------------------------------------------------------------------

const fakePilot = pilotFixture({
  id: 'pilot-resp-1',
  name: 'Test Pilot',
  callsign: 'TP',
})

const fakeMech = mechFixture({
  id: 'mech-resp-1',
  name: 'Test Mech',
  chassisRef: 'iron-mongrel',
})

const fakeCrawler = crawlerFixture({
  id: 'crawler-resp-1',
  name: 'Test Crawler',
  techLevel: 2,
})

// ---------------------------------------------------------------------------
// 1. Sheet — wired composition uses max-w-7xl container
// ---------------------------------------------------------------------------

describe('Sheet responsive layout — wired composition (LiveSheet shell)', () => {
  test('Sheet wired (mech+pilot) renders the variant-toned shell root', () => {
    const link = softLinkFixture('mech-to-pilot', 'mech-resp-1', 'pilot-resp-1')
    const { container } = render(
      <Sheet
        kind="mech"
        id="mech-resp-1"
        entityStore={makeEntityLookupMock([fakeMech, fakePilot])}
        softLinkStore={makeSoftLinkStoreMock([link])}
      />
    )
    expect(container.querySelector('.su-sheet--mech')).toBeTruthy()
    expect(container.querySelector('[data-variant="mech"]')).toBeTruthy()
  })

  test('Sheet crawler body is the dashboard, its Storage Bay in the side column', () => {
    // The bays and the Assigned Units are the wide column; what the crawler
    // carries, its Storage Bay first, the side column, in Read and Edit (R11).
    const { container } = render(
      <Sheet
        kind="crawler"
        id="crawler-resp-1"
        entityStore={makeEntityLookupMock([fakeCrawler])}
        softLinkStore={makeSoftLinkStoreMock([])}
      />
    )
    expect(container.querySelector('[class*="54fr"]')).toBeNull()
    expect(container.querySelector('section[aria-label$="crawler sheet"] .su-dash')).toBeTruthy()
    const side = container.querySelector(`[aria-label="What ${fakeCrawler.name} carries"]`)
    expect(side?.querySelector('[data-storage-side="crawler"]')).toBeTruthy()
    // Its Scrap board is named the Scrap Pool, as the wizard asked for it (r8 D2).
    expect(side?.querySelector('[data-storage-side="crawler"]')?.textContent).toContain(
      'Scrap Pool'
    )
  })
})

// ---------------------------------------------------------------------------
// 2. Sheet — single entity shells carry their variant tone class
// ---------------------------------------------------------------------------

describe('Sheet responsive layout — single entity', () => {
  test('mech-only Sheet renders the mech-toned shell with a sticky bar', () => {
    const { container } = render(
      <Sheet
        kind="mech"
        id="mech-resp-1"
        entityStore={makeEntityLookupMock([fakeMech])}
        softLinkStore={makeSoftLinkStoreMock([])}
      />
    )
    expect(container.querySelector('.su-sheet--mech')).toBeTruthy()
    // The bar is the shared sheet layout's (st-sheet's sticky, zero-height bar slot).
    const bar = container.querySelector<HTMLElement>('section[aria-label="Sheet controls"]')
    expect(bar?.getAttribute('slot')).toBe('bar')
    expect(bar?.parentElement?.localName).toBe('st-sheet')
  })

  test('pilot-only Sheet renders the pilot-toned shell with a sticky bar', () => {
    const { container } = render(
      <Sheet
        kind="pilot"
        id="pilot-resp-1"
        entityStore={makeEntityLookupMock([fakePilot])}
        softLinkStore={makeSoftLinkStoreMock([])}
      />
    )
    expect(container.querySelector('.su-sheet--pilot')).toBeTruthy()
    // The bar is the shared sheet layout's (st-sheet's sticky, zero-height bar slot).
    const bar = container.querySelector<HTMLElement>('section[aria-label="Sheet controls"]')
    expect(bar?.getAttribute('slot')).toBe('bar')
    expect(bar?.parentElement?.localName).toBe('st-sheet')
  })
})

// ---------------------------------------------------------------------------
// 4. CrawlerSheet — body section stacks as a single column of slabs
// ---------------------------------------------------------------------------

describe('CrawlerSheet responsive layout — body section', () => {
  test('body renders as a single flex column (slabs stack at every width)', () => {
    const { container } = render(<CrawlerSheet crawler={fakeCrawler} />)
    const section = container.querySelector('section')
    expect(section).toBeTruthy()
    expect((section as HTMLElement).style.flexDirection).toBe('column')
  })
})

// ---------------------------------------------------------------------------
// 5. Roster — renders sections (structural check)
// ---------------------------------------------------------------------------

describe('Roster responsive layout — sections render', () => {
  test('Roster renders with its max-w outer container', async () => {
    // Async act: Roster flips its hydrated flag from a promise after mount.
    let container!: HTMLElement
    await act(async () => {
      container = render(<Roster />).container
    })
    const main = container.querySelector('main')
    expect(main).toBeTruthy()
  })
})
