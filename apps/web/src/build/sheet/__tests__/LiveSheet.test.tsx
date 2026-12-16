/**
 * Tests for the LiveSheet shell (the binding):
 * - condense = sticky bar + MiniStat strip, shown while the shared sheet
 *   layout (`st-sheet`) is `compact`, with aria-hidden + pointer-events gating
 * - the strip, the variant's tone and the phone fold
 */

import { describe, expect, mock, test } from 'bun:test'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import type { EntityRef } from 'salvageunion-reference'
import { SalvageUnionReference, toEntityModel } from 'salvageunion-reference'
import { must } from '../../../components/__tests__/must'
import { EntitySurfaceProvider } from '../../../components/index'
import { LiveSheet } from '../LiveSheet'

const ENGINEER = { label: 'Class', name: 'Engineer' }

/**
 * Scrolls the sheet's stats away (or back): the kit's `st-sheet` reflects it
 * as its `compact` attribute, which the sheet watches.
 */
async function condense(on: boolean) {
  const sheet = must(document.querySelector<HTMLElement>('st-sheet'), 'st-sheet')
  await act(async () => {
    if (on) sheet.setAttribute('compact', '')
    else sheet.removeAttribute('compact')
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

function renderShell(props: Partial<Parameters<typeof LiveSheet>[0]> = {}) {
  return render(
    <LiveSheet
      variant="pilot"
      name="Mara Vex"
      strip={[
        { key: 'hp', label: 'HP', value: 7, max: 10 },
        { key: 'cargo', label: 'Cargo', value: 0, max: 6 },
      ]}
      renderBody={() => (
        <>
          {/* The body owns the identity band — the shell has no hero slot. */}
          <section aria-label="hero">Hero</section>
          <div>Body</div>
        </>
      )}
      {...props}
    />
  )
}

/** The sticky bar. The name is also the chapter band's h1, below it. */
function bar() {
  // By selector: at rest the bar is `visibility: hidden`, out of the role tree.
  return within(must(document.querySelector<HTMLElement>('section[aria-label="Sheet controls"]')))
}

function stripWrapper(): HTMLElement {
  // The condensed block wraps the name stamp and the live readouts — empty at
  // rest, filled and faded in once the hero scrolls out of view.
  return must(
    document.querySelector<HTMLElement>('section[aria-label="Sheet controls"] [data-sheet-strip]')
  )
}

// The KIND PILL is gone from the bar (and from the props): the gutter wordmark
// (PILOT / MECH / CRAWLER, running up the page margin) names the sheet's kind
// permanently, and repeating it in the condensed bar said the same word twice
// on one screen. These tests pin the NAME stamp alone, and that no kind label
// is rendered in the bar.
describe('LiveSheet — landmarks', () => {
  test('the sheet is the page’s one main, and its sticky bar is no second banner', () => {
    renderShell()
    expect(screen.getAllByRole('main')).toHaveLength(1)
    expect(screen.queryByRole('banner')).toBeNull()
    expect(screen.getByRole('main').contains(stripWrapper())).toBe(true)
  })
})

describe('LiveSheet — no bar at rest', () => {
  test('there is no back link, and the bar shows only once the stats row scrolls away', async () => {
    renderShell()
    expect(screen.queryByRole('link', { name: /back to/i })).toBeNull()
    const section = must(
      document.querySelector<HTMLElement>('section[aria-label="Sheet controls"]')
    )
    expect(section.style.visibility).toBe('hidden')
    // It is the kit's bar slot, which hangs from a zero-height sticky holder.
    expect(section.getAttribute('slot')).toBe('bar')
    await condense(true)
    expect(section.style.visibility).toBe('visible')
  })
})

describe('LiveSheet — condensed identity (name stamp)', () => {
  test('the name is not in the bar at rest — it lives in the poster below', () => {
    renderShell()
    // The condense block mounts its contents only once the hero scrolls out of
    // view, so the hero h1 is the one copy of the name on the page.
    expect(bar().queryByText('Mara Vex')).toBeNull()
    expect(stripWrapper().getAttribute('aria-hidden')).toBe('true')
  })

  test('the kind pill is never rendered in the bar', () => {
    renderShell()
    expect(screen.queryByText('Pilot')).toBeNull()
  })

  test('the name fades in once the hero scrolls out of view', async () => {
    renderShell()
    await condense(true)
    expect(bar().getByText('Mara Vex').closest('[aria-hidden="false"]')).not.toBeNull()
  })
})

describe('LiveSheet — the chapter band', () => {
  test('the name is the band’s h1 (its kind for screen readers) and its detail', () => {
    renderShell({ kindDetail: ENGINEER })
    const title = screen.getByRole('heading', { level: 1, name: 'Mara Vex (Pilot)' })
    const band = within(must(title.closest<HTMLElement>('.su-chapter-band')))
    // The kind is never stamped (EDL E9).
    expect(band.queryByText('pilot')).toBeNull()
    // What it is built as is a label-first chip: `CLASS | Engineer`.
    const chip = must(band.getByText('Engineer').closest('.su-stat-cell'))
    expect(chip.textContent).toBe('ClassEngineer')
  })

  test('a resolved detail opens and Peeks the entity it names', () => {
    const engineer = must(SalvageUnionReference.Classes.getByName('Engineer'))
    const entityRef = toEntityModel(engineer).ref
    const openPage = mock((_: EntityRef) => undefined)
    render(
      <EntitySurfaceProvider value={{ openPage }}>
        <LiveSheet
          variant="pilot"
          name="Mara Vex"
          renderBody={() => null}
          kindDetail={{ label: 'Class', name: 'Engineer', entityRef }}
        />
      </EntitySurfaceProvider>
    )
    const chip = screen.getByRole('button', { name: 'Class: Engineer' })
    expect(chip.getAttribute('data-peek')).toBe(`classes:${engineer.id}`)
    fireEvent.click(chip)
    expect(openPage).toHaveBeenCalledTimes(1)
  })

  // r5 A15 (SB5-19): moved into a Game, Play solo became Open table with no word why.
  test('in a Game the band says solo play is now its table', () => {
    renderShell({
      band: {
        game: { name: 'Tenacity', href: '/campaigns/g1' },
        doorNote: 'Solo play is now Tenacity’s table: Open table plays here.',
      },
    })
    const title = screen.getByRole('heading', { level: 1, name: 'Mara Vex (Pilot)' })
    const band = within(must(title.closest<HTMLElement>('.su-chapter-band')))
    expect(band.getByText('Solo play is now Tenacity’s table: Open table plays here.')).toBeTruthy()
  })

  test('a detail is stamped even when it repeats the name (ADR-066: explicit)', () => {
    renderShell({ name: 'Scrapper', kindDetail: { label: 'Chassis', name: 'Scrapper' } })
    const title = screen.getByRole('heading', { level: 1, name: 'Scrapper (Pilot)' })
    const band = must(title.closest<HTMLElement>('.su-chapter-band'))
    expect(within(band).getAllByText('Scrapper')).toHaveLength(2)
  })

  test('a mech built from a pattern names it, linked to its page', () => {
    renderShell({
      variant: 'mech',
      name: 'Mazona',
      quoted: true,
      fromPattern: { name: 'Nimble Hauler', href: '/p/pattern/p1' },
    })
    const title = screen.getByRole('heading', { level: 1, name: /“Mazona”/ })
    const band = must(title.closest<HTMLElement>('.su-chapter-band'))
    expect(within(band).getAllByText('Pattern')).toHaveLength(1)
    expect(within(band).getByText('Nimble Hauler').closest('a')?.getAttribute('href')).toBe(
      '/p/pattern/p1'
    )
  })

  test('a pattern-named mech with no pattern to name wears no bare PATTERN chip (r2 G2)', () => {
    renderShell({ variant: 'mech', name: 'Mazona', quoted: true })
    const title = screen.getByRole('heading', { level: 1, name: /“Mazona”/ })
    const band = must(title.closest<HTMLElement>('.su-chapter-band'))
    expect(within(band).queryByText('Pattern')).toBeNull()
  })

  test('the band’s controls sit in its top-right corner, above the name', () => {
    renderShell({
      band: { actions: <button type="button">Make a copy</button> },
      actions: <button type="button">Share</button>,
    })
    const corner = must(document.querySelector<HTMLElement>('.su-chapter-band__corner'))
    expect(within(corner).getByRole('button', { name: 'Make a copy' })).toBeTruthy()
    expect(within(corner).getByRole('button', { name: 'Share' })).toBeTruthy()
    const title = screen.getByRole('heading', { level: 1, name: 'Mara Vex (Pilot)' })
    expect(title.compareDocumentPosition(corner) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy()
  })

  test('nothing shows between the Union bar and the band: it is the sheet’s head', () => {
    renderShell()
    const band = must(document.querySelector<HTMLElement>('.su-chapter-band'))
    const head = must(band.parentElement)
    expect(head.getAttribute('slot')).toBe('head')
    expect(band.previousElementSibling).toBeNull()
  })

  test('a sheet with no controls has no corner', () => {
    renderShell()
    expect(document.querySelector('.su-chapter-band__corner')).toBeNull()
  })

  test('the stamp and the phone switch follow the name, and nothing is in the bar at rest', () => {
    renderShell({
      kindDetail: ENGINEER,
      actions: <button type="button">Share</button>,
      segments: [
        { key: 'pilot', label: 'Pilot', name: 'Mara Vex', href: '/pilots/p', active: true },
        { key: 'mech', label: 'Mech', name: 'Iron Jaw', href: '/mechs/m', active: false },
      ],
    })
    const title = screen.getByRole('heading', { level: 1, name: 'Mara Vex (Pilot)' })
    expect(bar().queryByRole('button', { name: 'Share' })).toBeNull()
    expect(bar().queryByRole('navigation', { name: 'Assigned sheets' })).toBeNull()
    const after = (el: Element) =>
      (title.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
    expect(after(screen.getByRole('navigation', { name: 'Assigned sheets' }))).toBe(true)
    expect(after(screen.getByText('Engineer'))).toBe(true)
    expect(must(title.closest('.su-chapter-band')).getAttribute('data-aside')).toBe('notch')
  })
})

describe('LiveSheet — the condensed bar’s linked units', () => {
  test('each other unit is its header-only Mini, linking to its sheet, never a chip', async () => {
    renderShell({
      segments: [
        { key: 'pilot', label: 'Pilot', name: 'Mara Vex', href: '/pilots/p', active: true },
        { key: 'mech', label: 'Mech', name: 'Iron Jaw', href: '/mechs/m', active: false },
      ],
    })
    await condense(true)
    const link = bar().getByRole('link', { name: /Iron Jaw/ })
    expect(link.getAttribute('href')).toContain('/mechs/m')
    expect(link.hasAttribute('data-tag')).toBe(false)
    expect(link.closest('.su-entity-mini')).not.toBeNull()
    // The sheet being read is not linked from its own bar.
    expect(bar().queryByRole('link', { name: /Mara Vex/ })).toBeNull()
  })

  test('the condensed name wraps rather than cutting to "…" (C5)', async () => {
    renderShell()
    await condense(true)
    const stamp = bar().getByText('Mara Vex')
    // Its stylesheet rule wraps it; nothing inline holds it to one line.
    expect(stamp.closest('.su-sheet-bar__name')).toBeTruthy()
    expect(stamp.style.textOverflow).toBe('')
    expect(stamp.style.whiteSpace).not.toBe('nowrap')
  })
})

/** The condensed bar's figure reading `text` ("7/10"). */
function figure(text: string): HTMLElement {
  const found = [...document.querySelectorAll<HTMLElement>('.su-sheet-bar__figure')].find(
    (el) => el.textContent === text
  )
  if (!found) throw new Error(`no ${text} figure`)
  return found
}

describe('LiveSheet — condense strip gating', () => {
  test('resting state: strip is aria-hidden with pointer-events disabled', () => {
    renderShell()
    const wrapper = stripWrapper()
    expect(wrapper.getAttribute('aria-hidden')).toBe('true')
    expect(wrapper.style.pointerEvents).toBe('none')
    expect(wrapper.style.opacity).toBe('0')
  })

  test('hero scrolled out: strip fades in, aria-hidden lifts, pointer events return', async () => {
    renderShell()
    await condense(true)

    const wrapper = stripWrapper()
    expect(wrapper.getAttribute('aria-hidden')).toBe('false')
    expect(wrapper.style.pointerEvents).toBe('')
    expect(wrapper.style.opacity).toBe('1')
    // Live stat readout present in the condensed bar, the kind a quiet word
    // after the name.
    expect(figure('7/10')).toBeTruthy()
    expect(bar().getByText('Pilot').closest('.su-sheet-bar__name')).toBeTruthy()
  })

  test('hero back in view: strip hides again', async () => {
    renderShell()
    await condense(true)
    await condense(false)
    expect(stripWrapper().getAttribute('aria-hidden')).toBe('true')
    expect(bar().queryByText('Mara Vex')).toBeNull()
  })

  test('the strip transitions opacity for the CSS fade', () => {
    renderShell()
    expect(stripWrapper().style.transitionProperty).toContain('opacity')
    expect(stripWrapper().style.transitionDuration).toBe('var(--dur-base)')
  })
})

describe('LiveSheet — strip values', () => {
  test('the strip shows each item as value/max', async () => {
    renderShell()
    await condense(true)
    expect(figure('7/10')).toBeTruthy()
    expect(figure('0/6')).toBeTruthy()
  })

  test('variant sets the sheet tone class on the root', () => {
    const { container } = renderShell()
    expect(container.querySelector('.su-sheet--pilot')).toBeTruthy()
  })

  test('mobilePriority:false strip items fold below sm', async () => {
    renderShell({
      strip: [
        { key: 'sp', label: 'SP', value: 5, max: 8 },
        { key: 'ep', label: 'EP', value: 3, max: 4, mobilePriority: false },
      ],
    })
    await condense(true)
    // Priority readout always visible; non-priority carries the fold class
    // (`.su-sheet-live-stat-fold`: hidden, inline-flex from sm). It rides the
    // outer stat cell (the value text's parent).
    const fold = 'su-sheet-live-stat-fold'
    const cell = (text: string) => must(figure(text).closest('.su-sheet-bar__vital'))
    expect(cell('5/8').classList.contains(fold)).toBe(false)
    expect(cell('3/4').classList.contains(fold)).toBe(true)
  })
})
