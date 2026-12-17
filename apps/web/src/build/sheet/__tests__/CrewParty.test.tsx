/**
 * CrewParty — a pilot's Party in a Game: each crewmate's pilot by name,
 * opening its sheet, and every Mech they bring as a chip; nothing at all
 * until the Game's listing comes.
 */

import { afterAll, describe, expect, test } from 'bun:test'
import { render, screen } from '@testing-library/react'
import { installServerMocks, setQueryAnswers } from '../../../components/__tests__/serverMock'

const serverMocks = await installServerMocks()
const { CrewParty } = await import('../CrewParty')

afterAll(() => {
  serverMocks.restore()
})

const row = (id: string, ownerId: string, body: object) => ({
  _id: `row-${id}`,
  appId: id,
  ownerId,
  body: { id, ...body },
})

const href = (kind: 'pilot' | 'mech', id: string) => `/${kind}/${id}/`

describe('CrewParty', () => {
  test('lists each crewmate’s pilot and their Mechs', () => {
    setQueryAnswers({
      'games.listing': {
        pilots: [
          row('p1', 'u1', { name: 'Mine', callsign: 'Self' }),
          row('p2', 'u2', { name: 'Ada', callsign: 'Bonesaw' }),
        ],
        mechs: [row('m2', 'u2', { name: 'Scrapper' }), row('m3', 'u2', { name: 'Atlas' })],
        crawlers: [],
        npcs: [],
        softLinks: [
          {
            id: 'l1',
            type: 'mech-to-pilot',
            from: { type: 'mech', id: 'm2' },
            to: { type: 'pilot', id: 'p2' },
          },
        ],
        primaryCrawlerId: null,
      },
    })
    render(<CrewParty gameId="g1" pilotId="p1" hrefFor={href} />)
    expect(screen.getByRole('region', { name: 'Party' })).toBeTruthy()
    expect(screen.getByRole('link', { name: /Bonesaw/ }).getAttribute('href')).toBe('/pilot/p2/')
    expect(screen.getByText('Scrapper')).toBeTruthy()
    expect(screen.getByText('Atlas')).toBeTruthy()
    expect(screen.queryByText('Self')).toBeNull()
  })

  test('draws nothing before the Game’s listing comes', () => {
    setQueryAnswers({ 'games.listing': undefined })
    const { container } = render(<CrewParty gameId="g1" pilotId="p1" hrefFor={href} />)
    expect(container.textContent).toBe('')
  })
})
