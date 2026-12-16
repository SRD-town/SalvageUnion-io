import { describe, expect, test } from 'bun:test'
import { ogImagePath } from '../../../src/lib/ogCard'
import { getItemStaticPaths, getPatternStaticPaths } from '../../../src/lib/staticPaths'
import { OG_CARD_SHOTS, ogCards } from '../ogCards'

const cards = [...ogCards()]

describe('the reference cards the build draws', () => {
  test('one per entity and pattern page, at the path the page names', () => {
    expect(cards).toHaveLength(getItemStaticPaths().length + getPatternStaticPaths().length)
    for (const [path, card] of cards)
      expect(path).toBe(ogImagePath(card.schema, card.item, card.pattern))
    expect(new Set(cards.map(([path]) => path)).size).toBe(cards.length)
  })

  test('each is drawn on /og-card/ and waited for by its own key', () => {
    const pattern = cards.find(([, card]) => card.pattern)?.[1]
    if (!pattern) throw new Error('no pattern card')
    expect(OG_CARD_SHOTS.path(pattern)).toBe(
      `/og-card/?schema=${pattern.schema}&item=${pattern.item}&pattern=${pattern.pattern}`
    )
    expect(OG_CARD_SHOTS.ready?.(pattern)).toBe(
      `html[data-og-current="${pattern.schema}/${pattern.item}/pattern/${pattern.pattern}"]`
    )
    expect(OG_CARD_SHOTS.redraw?.({ schema: 'chassis', item: 'mule' })).toBe(
      'window.__ogSetEntity("chassis", "mule", "")'
    )
  })
})
