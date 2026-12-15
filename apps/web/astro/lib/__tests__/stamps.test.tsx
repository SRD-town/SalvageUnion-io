/**
 * `renderStamps`: the footer's stamps reach a reference page with their
 * shadow roots filled in, since the page loads no script that would draw them.
 */

import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { Footer } from '../../../src/components/app'
import { CiteLine } from '../../../src/components/index'
import { DISCORD_SAMPLES } from '../../../src/generated/discordSamples'
import { DiscordReply } from '../../../src/reference/DiscordReply'
import { renderStamps } from '../stamps'

const footer = (): string =>
  renderToStaticMarkup(<Footer links={[]} poweredBySalvageUrl="/mark.webp" />)

describe('renderStamps', () => {
  it('fills in the three stamps the footer draws, with their links', async () => {
    const html = await renderStamps(footer())
    for (const [tag, href] of [
      ['st-kithtown-stamp', 'https://dev.kith.town'],
      ['st-jrvs-works-stamp', 'https://jrvs.works'],
      ['randsum-rolls-by', 'https://randsum.dev'],
    ] as const) {
      const at = html.indexOf(`<${tag}`)
      expect(at).toBeGreaterThan(-1)
      const element = html.slice(at, html.indexOf(`</${tag}>`, at))
      expect(element).toContain('<template shadowroot')
      expect(element).toContain(`href="${href}"`)
    }
  })

  it("fills in the Discord page's reply from its JSON attribute", async () => {
    const html = await renderStamps(
      renderToStaticMarkup(<DiscordReply sample={DISCORD_SAMPLES.roll} label="A reply" />)
    )
    expect(html).toContain('<template shadowroot')
    // Drawn in the shadow root, not only carried in the attribute.
    const drawn = html.slice(html.indexOf('<template shadowroot'))
    expect(drawn).toContain(DISCORD_SAMPLES.roll.command.slice(1))
    expect(html).toMatch(/part="card"[^>]*--_dc-accent/)
  })

  it("draws a citation line's separators, its printings kept in their slots", async () => {
    const line = 'Workshop Manual · p.100 // Starter Set (PC) · p.12'
    const html = await renderStamps(
      renderToStaticMarkup(<CiteLine text={line} hrefs={['/sources/workshop-manual/']} />)
    )
    const shadow = html.slice(html.indexOf('<template shadowroot'), html.indexOf('</template>'))
    expect(shadow).toContain('part="separator"')
    expect(shadow).toContain('name="printing-1"')
    expect(shadow).toContain('name="printing-2"')
    // The site's own printings follow the shadow root, inside the element.
    const light = html.slice(html.indexOf('</template>'), html.indexOf('</st-citation>'))
    expect(light).toContain('slot="printing-1"')
    expect(light).toContain('href="/sources/workshop-manual/"')
    expect(light).toContain('slot="printing-2"')
    expect(html).not.toMatch(/<!--\/?lit-|<\?lit\$/)
  })

  it('leaves no Lit hydration markers behind', async () => {
    expect(await renderStamps(footer())).not.toMatch(/<!--\/?lit-|<\?lit\$/)
  })

  it('leaves markup without stamps as it was', async () => {
    expect(await renderStamps('<p>No stamps</p>')).toBe('<p>No stamps</p>')
  })
})
