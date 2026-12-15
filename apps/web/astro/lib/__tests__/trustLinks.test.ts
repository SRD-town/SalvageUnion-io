/**
 * What a first visit checks before it trusts a site, read from the built
 * documents: every page type ends on the same site links in the same order,
 * a link off the site says so, and About names the licence and the source.
 */

import { describe, expect, it } from 'bun:test'
import { META_DESCRIPTION_MAX, SITE_URL } from '../../../src/lib/constants'
import { SITE_LINKS } from '../../../src/lib/docPages'
import { shells } from './pages'

const first = (pattern: string): string =>
  shells.find((shell) => shell.module.pattern === pattern)?.pages[0]?.render() ?? ''

/** Every `<a …>` open tag in `html`. */
const anchors = (html: string): string[] => html.match(/<a\b[^>]*>/g) ?? []

/** The site pages a document's footer links (its Site nav, not a citation's books), in order. */
function footerLinks(html: string): string[] {
  const footer = /<footer[\s\S]*<\/footer>/.exec(html)?.[0] ?? ''
  const nav = /<nav aria-label="Site"[^>]*>[\s\S]*?<\/nav>/.exec(footer)?.[0] ?? ''
  return anchors(nav).map((tag) => /href="([^"]*)"/.exec(tag)?.[1] ?? '')
}

// The og card's page is a bare screenshot frame: no chrome to check.
const DRESSED = shells.map((shell) => shell.module.pattern).filter((p) => p !== '/og-card')

describe('the site’s trust links', () => {
  it.each(DRESSED)('end the first %s page, in the one order', (pattern) => {
    expect(footerLinks(first(pattern))).toEqual(SITE_LINKS.map((link) => link.href))
  })

  it.each(DRESSED)('mark every new-tab link on the first %s page noopener', (pattern) => {
    const unsafe = anchors(first(pattern)).filter(
      (tag) => tag.includes('target="_blank"') && !/rel="[^"]*noopener/.test(tag)
    )
    expect(unsafe).toEqual([])
  })

  it('keeps the referrer on the home page’s own links, and drops it only off the site', () => {
    const withRel = anchors(first('/')).filter((tag) => tag.includes('rel="noopener'))
    expect(withRel.length).toBeGreaterThan(0)
    for (const tag of withRel) {
      expect(tag).toContain('target="_blank"')
      expect(tag).toMatch(/href="https:\/\//)
    }
  })

  it('names the licence and the source on About', () => {
    const hrefs = anchors(first('/about')).map((tag) => /href="([^"]*)"/.exec(tag)?.[1])
    expect(hrefs).toContain('https://leyline.press/pages/salvage-union-open-game-licence-1-0b')
    expect(hrefs).toContain('https://github.com/kith-town/SalvageUnion-io')
  })

  it('publishes the site’s policy at /privacy and keeps the bot’s own at /bot/privacy', () => {
    const site = first('/privacy')
    expect(site).toContain('<title>Privacy Policy · SalvageUnion.io</title>')
    expect(site).toContain(`<link rel="canonical" href="${SITE_URL}/privacy/"/>`)
    const description = /<meta name="description" content="([^"]*)"/.exec(site)?.[1] ?? ''
    expect(description.length).toBeGreaterThan(0)
    expect(description.length).toBeLessThanOrEqual(META_DESCRIPTION_MAX)
    const hrefs = anchors(site).map((tag) => /href="([^"]*)"/.exec(tag)?.[1])
    expect(hrefs).toContain('/bot/privacy/')
    expect(hrefs).toContain('mailto:privacy@salvageunion.io')
    // Discord's developer portal names the bot's policy by this address.
    expect(first('/bot/privacy')).toContain('Salvage Union Bot — Privacy Policy')
  })
})
