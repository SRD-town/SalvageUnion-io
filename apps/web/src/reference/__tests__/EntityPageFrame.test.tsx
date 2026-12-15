/**
 * The entity page's frame: the head cluster (parent link, "Build With This")
 * and, on a creation guide, the foot that ends the page on its exits.
 */

import { describe, expect, test } from 'bun:test'
import { render, screen, within } from '@testing-library/react'
import { SalvageUnionReference, toEntityModel } from 'salvageunion-reference'
import { must } from '../../components/__tests__/must'
import { resolveEntityPageMeta } from '../../components/index'
import { appPath } from '../../lib/appBase'
import { buildLinkFor, guideExitsFor, STARTER_SET_HREF } from '../../lib/buildLink'
import { EntityPageFrame } from '../EntityPageFrame'

const guide = (name: string) => must(SalvageUnionReference.Guides.getByName(name))

function renderGuide(name: string) {
  const item = guide(name)
  return render(
    <EntityPageFrame
      title={item.name}
      tone="rules"
      meta={resolveEntityPageMeta(item)}
      exits={guideExitsFor('guides', item)}
    >
      <p>Body of {item.name}</p>
    </EntityPageFrame>
  )
}

describe('EntityPageFrame', () => {
  test('a creation guide ends on its exits: build, the next guide, and the Starter Set', () => {
    renderGuide('Create a Pilot')
    const exits = screen.getByRole('navigation', { name: 'Where next' })
    const links = within(exits).getAllByRole('link')
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      `${appPath('/pilots/new?mode=guided')}`,
      '/guides/create-a-mech/',
      STARTER_SET_HREF,
    ])
    expect(within(exits).getByRole('link', { name: 'Build a Pilot' })).toBeDefined()
    expect(within(exits).getByRole('link', { name: /Next: Create a Mech/ })).toBeDefined()
    expect(within(exits).getByRole('link', { name: 'Or play the Starter Set' })).toBeDefined()
    // The exits follow the body.
    const body = screen.getByText('Body of Create a Pilot')
    expect(body.compareDocumentPosition(exits) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  test('the last creation guide has no next link', () => {
    renderGuide('Create a Crawler')
    const exits = screen.getByRole('navigation', { name: 'Where next' })
    expect(within(exits).getAllByRole('link')).toHaveLength(2)
    expect(within(exits).queryByRole('link', { name: /^Next:/ })).toBeNull()
    expect(within(exits).getByRole('link', { name: 'Build a crawler' })).toBeDefined()
  })

  test('any other page has no exits', () => {
    renderGuide('Heat')
    expect(screen.queryByRole('navigation', { name: 'Where next' })).toBeNull()
  })

  test('a chassis page carries "Build With This" into the mech wizard', () => {
    const mule = must(SalvageUnionReference.Chassis.getByName('Mule'))
    render(
      <EntityPageFrame
        title={mule.name}
        tone="mech"
        meta={resolveEntityPageMeta(mule)}
        build={buildLinkFor('chassis', mule)}
      >
        <p>Mule body</p>
      </EntityPageFrame>
    )
    const link = screen.getByRole('link', { name: 'Build With This: a mech' })
    expect(link.getAttribute('href')).toBe(`${appPath('/mechs/new?mode=guided&chassis=mule')}`)
  })

  test('every show page carries Share, before "Build With This" where it has one', () => {
    const mule = must(SalvageUnionReference.Chassis.getByName('Mule'))
    render(
      <EntityPageFrame
        title={mule.name}
        tone="mech"
        meta={resolveEntityPageMeta(mule)}
        build={buildLinkFor('chassis', mule)}
      >
        <p>Mule body</p>
      </EntityPageFrame>
    )
    const share = screen.getByRole('button', { name: 'Share this page' })
    const build = screen.getByRole('link', { name: 'Build With This: a mech' })
    // Both are the band's action, Build With This last (EDL E20).
    expect(share.closest('.su-chapter-band__action')).toBe(
      build.closest('.su-chapter-band__action')
    )
    expect(share.compareDocumentPosition(build) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // Static markup the client entry makes live (`watchSharePage`): no island.
    expect(share.hasAttribute('data-share-page')).toBe(true)
    expect(share.closest('[data-island]')).toBeNull()
    // A copy shows the word beside its Check (r4 F8): in the markup, shown by
    // `data-copied`, and said aloud by the status, never twice.
    const copied = share.querySelector('.su-share-page__copied')
    expect(copied?.textContent).toBe('Copied')
    expect(copied?.getAttribute('aria-hidden')).toBe('true')
  })

  test('beside Share, a quiet Report a correction opens a new issue naming the page', () => {
    const mule = must(SalvageUnionReference.Chassis.getByName('Mule'))
    render(
      <EntityPageFrame title={mule.name} tone="mech" meta={resolveEntityPageMeta(mule)}>
        <p>Mule body</p>
      </EntityPageFrame>
    )
    const share = screen.getByRole('button', { name: 'Share this page' })
    const report = screen.getByRole('link', { name: /^Report a correction/ })
    expect(report.closest('.su-chapter-band__action')).toBe(
      share.closest('.su-chapter-band__action')
    )
    expect(report.getAttribute('target')).toBe('_blank')
    const url = new URL(report.getAttribute('href') ?? '')
    expect(url.pathname).toBe('/kith-town/SalvageUnion-io/issues/new')
    expect(url.searchParams.get('title')).toBe('Correction: Mule')
    expect(url.searchParams.get('body')).toContain('Page: Mule (Chassis)')
  })

  test('a page with nothing to build still carries Share', () => {
    renderGuide('Heat')
    expect(screen.getByRole('button', { name: 'Share this page' })).toBeDefined()
  })

  test('a pattern page links back to its parent beside the title', () => {
    const mule = must(SalvageUnionReference.Chassis.getByName('Mule'))
    const hauler = must(mule.patterns?.find((p) => p.name === 'Hauler'))
    render(
      <EntityPageFrame
        title={`"${hauler.name}"`}
        tone="mech"
        meta={resolveEntityPageMeta(mule, hauler)}
        parent={{ label: 'Pattern of', entityRef: toEntityModel(mule).ref, href: '/chassis/mule/' }}
      >
        <p>Hauler body</p>
      </EntityPageFrame>
    )
    // The label-first chip (`PATTERN OF | Mule`): it opens the chassis and Peeks it.
    const parent = screen.getByRole('link', { name: 'Pattern of: Mule' })
    expect(parent.getAttribute('href')).toBe('/chassis/mule/')
    expect(parent.getAttribute('data-peek')).toBe(`chassis:${mule.id}`)
    expect(parent.querySelector('.su-stat-plate--label')?.textContent).toBe('Pattern of')
  })

  test('the body is the one page body, on the one measure', () => {
    const item = guide('Heat')
    const { container } = render(
      <EntityPageFrame title="Heat" tone="rules" meta={resolveEntityPageMeta(item)}>
        <p>Heat body</p>
      </EntityPageFrame>
    )
    const body = container.querySelector<HTMLElement>('.su-entity__body')
    expect(body?.classList.contains('su-page-body')).toBe(true)
  })
})
