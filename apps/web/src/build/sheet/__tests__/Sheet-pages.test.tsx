/**
 * A unit's sheet pages (the shared sheet layout): Sheet · Story · Log right of
 * the name, each a `?tab=` address on the unit's own page. Story is the unit's
 * words in full, Log the Change Log for a sheet the viewer may write, and a
 * sheet opened inside another page (Play's) swaps its pages in place.
 */

import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { crawlerFixture, mechFixture, pilotFixture } from '../../../components/__tests__/fixtures'
import { hydrateStores } from '../../../components/__tests__/hydrateStores'
import {
  makeEntityLookupMock,
  makeSoftLinkStoreMock,
} from '../../../components/__tests__/mockEntityStore'
import { installServerMocks } from '../../../components/__tests__/serverMock'

// Module scope, before the imports below — see `serverMock.ts`.
const serverMocks = await installServerMocks()
afterAll(() => serverMocks.restore())

const { Sheet } = await import('../Sheet')
const { SheetOwnsPage } = await import('../sheetTab.model')

beforeAll(hydrateStores)
/** The test DOM's own address (happy-dom's `setURL`). */
const happyDOM = (window as unknown as { happyDOM: { setURL(url: string): void } }).happyDOM
const goTo = (path: string) => happyDOM.setURL(`http://localhost${path}`)
afterEach(() => goTo('/'))

const LONG = Array.from({ length: 12 }, (_, i) => `Line ${i + 1} of what was written.`).join('\n\n')
const pilot = pilotFixture({
  id: 'pilot-pages-1',
  callsign: 'Wren',
  motto: 'Never twice',
  description: LONG,
})
const mech = mechFixture({ id: 'mech-pages-1', name: 'Mule', chassisRef: 'mule' })

function at(search: string) {
  goTo(`/build/pilots/${pilot.id}${search}`)
}

function showPilot(readOnly = false) {
  return render(
    <Sheet
      kind="pilot"
      id={pilot.id}
      entityStore={makeEntityLookupMock([pilot])}
      softLinkStore={makeSoftLinkStoreMock([])}
      readOnly={readOnly}
    />
  )
}

const pages = () => within(screen.getByRole('navigation', { name: 'Sheet pages' }))

describe('the sheet pages', () => {
  test('each is a link on this page that names its tab, the one shown marked current', () => {
    at('')
    showPilot()
    const sheet = pages().getByRole('link', { name: 'Sheet' })
    expect(sheet.getAttribute('aria-current')).toBe('page')
    expect(sheet.getAttribute('href')).toBe(`/build/pilots/${pilot.id}?tab=sheet`)
    expect(pages().getByRole('link', { name: 'Story' }).getAttribute('href')).toBe(
      `/build/pilots/${pilot.id}?tab=story`
    )
    expect(pages().getByRole('link', { name: 'Log' })).toBeTruthy()
  })

  test('the Log page is the Change Log, in place of the dash', async () => {
    at('?tab=log')
    const { container } = showPilot()
    expect(pages().getByRole('link', { name: 'Log' }).getAttribute('aria-current')).toBe('page')
    expect(await screen.findByText('Change Log')).toBeTruthy()
    expect(container.querySelector('.su-dash-story')).toBeNull()
  })

  test('a sheet the viewer may not write has no Log', () => {
    at('')
    showPilot(true)
    expect(pages().queryByRole('link', { name: 'Log' })).toBeNull()
  })

  test('the Story page shows what was written in full', () => {
    at('?tab=story')
    const { container } = showPilot(true)
    expect(pages().getByRole('link', { name: 'Story' }).getAttribute('aria-current')).toBe('page')
    const story = container.querySelector('.su-dash-story')
    expect(story).toBeTruthy()
    expect(within(story as HTMLElement).getByText('Line 12 of what was written.')).toBeTruthy()
    expect(story?.querySelector('[data-clamp]')).toBeNull()
  })

  test('a unit with nothing written says so on its Story page', () => {
    goTo(`/build/mechs/${mech.id}?tab=story`)
    const { container } = render(
      <Sheet
        kind="mech"
        id={mech.id}
        entityStore={makeEntityLookupMock([mech])}
        softLinkStore={makeSoftLinkStoreMock([])}
        readOnly
      />
    )
    expect(container.querySelector('.su-dash-story')).toBeTruthy()
  })

  test("a crawler's Story page holds what was written about it", () => {
    const crawler = crawlerFixture({ id: 'crawler-pages-1', description: LONG })
    goTo(`/build/crawlers/${crawler.id}?tab=story`)
    const { container } = render(
      <Sheet
        kind="crawler"
        id={crawler.id}
        entityStore={makeEntityLookupMock([crawler])}
        softLinkStore={makeSoftLinkStoreMock([])}
        readOnly
      />
    )
    const story = container.querySelector<HTMLElement>('.su-dash-story')
    expect(story).toBeTruthy()
    expect(within(story as HTMLElement).getByText('Line 12 of what was written.')).toBeTruthy()
  })

  test('a sheet inside another page swaps its pages in place, the address untouched', () => {
    at('?tab=story')
    const { container } = render(
      <SheetOwnsPage.Provider value={false}>
        <Sheet
          kind="pilot"
          id={pilot.id}
          entityStore={makeEntityLookupMock([pilot])}
          softLinkStore={makeSoftLinkStoreMock([])}
          readOnly
        />
      </SheetOwnsPage.Provider>
    )
    // The host's `?tab=` is not the sheet's: it opens on the Sheet page.
    expect(pages().queryByRole('link')).toBeNull()
    expect(pages().getByRole('button', { name: 'Sheet' }).getAttribute('aria-current')).toBe('true')
    expect(container.querySelector('.su-dash-story')).toBeNull()
    fireEvent.click(pages().getByRole('button', { name: 'Story' }))
    expect(pages().getByRole('button', { name: 'Story' }).getAttribute('aria-current')).toBe('true')
    expect(container.querySelector('.su-dash-story')).toBeTruthy()
    expect(location.search).toBe('?tab=story')
  })
})
