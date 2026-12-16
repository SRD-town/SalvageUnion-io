import { describe, expect, test } from 'bun:test'
import { gameTabPath, parseGameTab } from '../gameTabs.model'

describe('a Game page’s tabs', () => {
  test('a ?tab= value names its tab; anything else is Overview', () => {
    expect(parseGameTab('crew')).toBe('crew')
    expect(parseGameTab('table')).toBe('table')
    expect(parseGameTab(undefined)).toBe('overview')
    expect(parseGameTab('sessions')).toBe('overview')
    expect(parseGameTab(3)).toBe('overview')
  })

  test('every tab names itself, so only the open one reads as open', () => {
    expect(gameTabPath('g 1', 'overview')).toBe('/campaigns/g%201?tab=overview')
    expect(gameTabPath('g1', 'crew')).toBe('/campaigns/g1?tab=crew')
  })
})
