/**
 * crewParty — a pilot's Party in a Game: every other pilot someone holds,
 * each with their assigned Mech first and the other Mechs their player
 * brings, never the sheet's own pilot or a unit nobody holds.
 */

import { describe, expect, test } from 'bun:test'
import type { ServerOwnable } from '../../../lib/games/gameRoster'
import { crewParty } from '../crewParty.model'

const row = (id: string, ownerId: string | null, body: object): ServerOwnable => ({
  _id: `row-${id}`,
  appId: id,
  ownerId,
  body: { id, ...body },
})

const pilots = [
  row('p-self', 'u-self', { name: 'Mine', callsign: 'Self' }),
  row('p-ada', 'u-ada', { name: 'Ada Vance', callsign: 'Bonesaw' }),
  row('p-bo', 'u-bo', { name: 'Bo', callsign: 'Rook' }),
  row('p-free', null, { name: 'Pre-gen', callsign: 'Spare' }),
]
const mechs = [
  row('m-self', 'u-self', { name: 'Mule' }),
  row('m-ada', 'u-ada', { name: 'Scrapper' }),
  row('m-ada-2', 'u-ada', { name: 'Spare Atlas' }),
  row('m-free', null, { name: 'Nobody' }),
]
const softLinks = [
  {
    type: 'mech-to-pilot' as const,
    from: { type: 'mech', id: 'm-self' },
    to: { type: 'pilot', id: 'p-self' },
  },
  {
    type: 'mech-to-pilot' as const,
    from: { type: 'mech', id: 'm-ada' },
    to: { type: 'pilot', id: 'p-ada' },
  },
] as const

const party = (pilotId = 'p-self') =>
  crewParty({
    pilotId,
    listing: { pilots, mechs, softLinks: [...softLinks] as never },
    hrefFor: (kind, id) => `/${kind}/${id}/`,
    playerOf: (id) => (id === 'p-ada' ? 'Ada' : undefined),
  })

describe('crewParty', () => {
  test('lists every other held pilot, by callsign, linked to its sheet', () => {
    expect(party().map((m) => m.pilot)).toEqual([
      { id: 'p-ada', name: 'Bonesaw', href: '/pilot/p-ada/' },
      { id: 'p-bo', name: 'Rook', href: '/pilot/p-bo/' },
    ])
  })

  test('each pilot brings its assigned Mech first, then its player’s other Mechs', () => {
    const [ada, bo] = party()
    expect(ada?.mechs.map((m) => m.name)).toEqual(['Scrapper', 'Spare Atlas'])
    expect(ada?.mechs[0]?.href).toBe('/mech/m-ada/')
    expect(bo?.mechs).toEqual([])
  })

  test('names who plays them when the Game says', () => {
    const [ada, bo] = party()
    expect(ada?.player).toBe('Ada')
    expect(bo?.player).toBeUndefined()
  })

  test('on a crewmate’s sheet, the viewer’s own pilot and Mech are in the Party', () => {
    const self = party('p-ada').find((m) => m.pilot.id === 'p-self')
    expect(self?.mechs.map((m) => m.name)).toEqual(['Mule'])
  })

  test('a player with two pilots shows only each one’s assigned Mech', () => {
    const two = crewParty({
      pilotId: 'p-self',
      listing: {
        pilots: [...pilots, row('p-ada-2', 'u-ada', { name: 'Second', callsign: 'Second' })],
        mechs,
        softLinks: [...softLinks] as never,
      },
      hrefFor: () => undefined,
    })
    expect(two.find((m) => m.pilot.id === 'p-ada')?.mechs.map((m) => m.name)).toEqual(['Scrapper'])
    expect(two.find((m) => m.pilot.id === 'p-ada-2')?.mechs).toEqual([])
  })
})

describe('crewParty with links that do not match the Game', () => {
  test('a link to a pilot the Game no longer lists leaves the Mech its player’s', () => {
    const [ada] = crewParty({
      pilotId: 'p-self',
      listing: {
        pilots,
        mechs,
        softLinks: [
          ...softLinks,
          {
            type: 'mech-to-pilot',
            from: { type: 'mech', id: 'm-ada-2' },
            to: { type: 'pilot', id: 'gone' },
          },
        ] as never,
      },
      hrefFor: () => undefined,
    })
    expect(ada?.mechs.map((m) => m.name)).toEqual(['Scrapper', 'Spare Atlas'])
  })
})
