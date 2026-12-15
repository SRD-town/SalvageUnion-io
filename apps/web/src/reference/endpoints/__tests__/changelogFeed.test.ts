import { describe, expect, it } from 'bun:test'
import { changelogFeed } from '../changelogFeed'

const feed = changelogFeed([
  {
    date: '2026-12-09',
    items: ['marks & things ([#2011](https://github.com/kith-town/SalvageUnion-io/pull/2011))'],
  },
  { date: '2026-12-07', items: ['a <finishing> pass'] },
])

describe('changelogFeed', () => {
  it('is an Atom feed of the page, updated on its newest day', () => {
    expect(
      feed.startsWith(
        '<?xml version="1.0" encoding="utf-8"?><feed xmlns="http://www.w3.org/2005/Atom">'
      )
    ).toBe(true)
    expect(feed).toContain('<title>Changelog · SalvageUnion.io</title>')
    expect(feed).toContain(
      '<link rel="self" type="application/atom+xml" href="https://salvageunion.io/changelog.xml"/>'
    )
    expect(feed).toContain('</entry></feed>')
    expect(feed.indexOf('<updated>2026-12-09T00:00:00Z</updated>')).toBeLessThan(
      feed.indexOf('<entry>')
    )
  })

  it('gives each day an entry linking its heading on the page', () => {
    expect(feed).toContain('<id>https://salvageunion.io/changelog/#2026-12-07</id>')
    expect(feed).toContain('<link href="https://salvageunion.io/changelog/#2026-12-09"/>')
    expect(feed.match(/<entry>/g)?.length).toBe(2)
  })

  it('carries each day’s items as escaped HTML, a PR link linked', () => {
    expect(feed).toContain(
      '&lt;li&gt;marks &amp;amp; things (&lt;a href=&quot;https://github.com/kith-town/SalvageUnion-io/pull/2011&quot;&gt;#2011&lt;/a&gt;)&lt;/li&gt;'
    )
    expect(feed).toContain('a &amp;lt;finishing&amp;gt; pass')
  })
})
