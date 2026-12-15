/**
 * A Compact's head: its labels (the HOMEBREW stamp, a unit's note) sit on the
 * name's line, right of the name — never a stamp riding the frame, never a
 * line above it. The kind is never stamped (E9): the title carries it for
 * screen readers. The chips share the name's heading (E17).
 */
import { describe, expect, test } from 'bun:test'
import { render, screen } from '@testing-library/react'
import { SalvageUnionReference } from 'salvageunion-reference'
import { Entity } from '../Entity'
import { RowDress } from '../rowDress'

const need = <T,>(value: T | undefined, label: string): T => {
  if (value === undefined) throw new Error(`fixture missing: ${label}`)
  return value
}
const drill = () => need(SalvageUnionReference.Systems.getByName('Salvaging Drill'), 'drill')
const juryRig = () => need(SalvageUnionReference.Abilities.getByName('Jury Rig'), 'jury rig')
const keyword = () => need(SalvageUnionReference.Keywords.all()[0], 'a keyword')

const headOf = (name: string) => {
  const head = screen.getByText(name).closest('.su-entity-compact__head')
  if (!(head instanceof HTMLElement)) throw new Error('no head band')
  return head
}

/** The name's box on the band: its paper cut-out over a body, else the title itself. */
const nameBox = (name: string) => {
  const title = screen.getByText(name)
  return title.closest('.su-entity-compact__notch') ?? title
}

describe('Compact labels', () => {
  test("the name's tab leads with the name, then its hole; a row has no hole", () => {
    const { unmount } = render(<Entity size="compact" entity={drill()} />)
    const notch = nameBox('Salvaging Drill')
    // The chip fill walks first children to the name (`atoms/chipFill.ts`).
    expect(notch.firstElementChild?.classList.contains('su-entity-compact__title')).toBe(true)
    expect(notch.lastElementChild?.className).toBe('su-entity-compact__hole')
    unmount()
    render(
      <RowDress.Provider value>
        <Entity size="compact" entity={drill()} />
      </RowDress.Provider>
    )
    expect(headOf('Salvaging Drill').querySelector('.su-entity-compact__hole')).toBeNull()
  })

  test('the kind is no stamp: the title ends with it, for screen readers only', () => {
    render(<Entity size="compact" entity={drill()} />)
    const head = headOf('Salvaging Drill')
    expect(head.firstElementChild?.className).toBe('su-entity-compact__line')
    const kind = head.querySelector('.su-entity-compact__title .su-sr-only')
    expect(kind?.textContent).toBe(' (System)')
    expect(head.querySelector('.su-entity-compact__labels')?.textContent ?? '').toBe('')
  })

  test('the name wears the cut-out, its chips on the band beside it, in one group', () => {
    render(<Entity size="compact" entity={drill()} />)
    const head = headOf('Salvaging Drill')
    // The name and its chips share one heading: the name first, so it keeps the
    // tab at the band's foot, the chips right of it (under it on a phone).
    const heading = head.querySelector('.su-entity-compact__heading--cut')
    expect(heading?.firstElementChild?.className).toBe('su-entity-compact__name')
    // The chips (with any type stamp beside them) follow the name, never inside it.
    const chips = heading?.lastElementChild?.closest('[data-chip-group]')
      ? heading?.lastElementChild
      : heading?.lastElementChild?.querySelector(':scope > [data-chip-group]')
    expect(chips?.getAttribute('data-chip-group')).toBe('')
    expect(heading?.querySelector('.su-entity-compact__name [data-chip-group]')).toBeNull()
    // Every Compact wears the cut-out, chips or not.
    expect(head.dataset.notch).toBe('true')
    expect(nameBox('Salvaging Drill').className).toBe('su-entity-compact__notch')
  })

  test('over a body a head with no chips sets its name on the paper cut-out', () => {
    const entry = keyword()
    render(<Entity size="compact" entity={entry} lead />)
    const head = headOf(entry.name)
    expect(head.dataset.notch).toBe('true')
    expect(nameBox(entry.name).className).toBe('su-entity-compact__notch')
  })

  test('omitting the kind drops it from the title too', () => {
    render(<Entity size="compact" entity={drill()} omit={['kind']} />)
    expect(headOf('Salvaging Drill').querySelector('.su-sr-only')).toBeNull()
  })

  test("an ability's tier banner wears its tier; its kind and tree are read out", () => {
    render(<Entity size="compact" entity={juryRig()} />)
    const head = headOf('Jury Rig')
    // A Core ability's Compact wears the Core tier: pilot orange.
    expect(head.dataset.fill).toBe('tone')
    expect(head.style.getPropertyValue('--su-strip')).toBe('var(--color-pilot)')
    expect(head.querySelector('.su-sr-only')?.textContent).toContain('Ability')
  })

  test("an ability's tier numeral leads its band, unless the context sets it (`omit` tier)", () => {
    const { unmount } = render(<Entity size="compact" entity={juryRig()} />)
    expect(
      headOf('Jury Rig').querySelector('.su-entity-compact__line')?.firstElementChild?.textContent
    ).toBe('1')
    unmount()
    render(<Entity size="compact" entity={juryRig()} omit={['kind', 'tier']} />)
    const head = headOf('Jury Rig')
    expect(head.dataset.fill).toBe('tone')
    expect(head.textContent).not.toMatch(/^1/)
    expect(head.querySelector('.su-entity-compact__title')?.textContent).toBe('Jury Rig')
  })

  test('the tier numeral stays on the band, first on the line; an ability keeps its cut-out with chips', () => {
    const charge = need(SalvageUnionReference.Abilities.getByName('Charge'), 'charge')
    render(<Entity size="compact" entity={charge} />)
    const head = headOf('Charge')
    const line = head.querySelector('.su-entity-compact__line')
    expect(line?.firstElementChild?.classList[0]).toBe('su-entity-compact__tier')
    expect(line?.firstElementChild?.textContent).toBe('1')
    // Every ability's name sits on the cut-out; its chips stay on the band beside it.
    expect(head.dataset.notch).toBe('true')
    expect(nameBox('Charge').className).toBe('su-entity-compact__notch')
    expect(head.textContent).toContain('Free Action')
  })
})
