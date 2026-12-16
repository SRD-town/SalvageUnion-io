import { describe, expect, it } from 'bun:test'
import {
  bumpUsage,
  dropAccountTotals,
  putAccountTotals,
  readMetrics,
  touchGuild,
  weekStartOf,
} from '../signals'
import { publishGame, testDb } from './d1'

/** Usage metrics in the shared database (ADR-057): counts, never who. */

const DAY = 86_400_000
/** Monday 2026-10-19 00:00 UTC. */
const MONDAY = Date.UTC(2026, 9, 19)

describe('weekStartOf', () => {
  it('files every moment of a week under its Monday', () => {
    expect(weekStartOf(MONDAY)).toBe(MONDAY)
    expect(weekStartOf(MONDAY + 6 * DAY + DAY - 1)).toBe(MONDAY)
    expect(weekStartOf(MONDAY + 7 * DAY)).toBe(MONDAY + 7 * DAY)
  })
})

describe('the weekly counters', () => {
  it('count per key per week, and read the last eight weeks newest first', async () => {
    const db = testDb()
    await bumpUsage(db, 'bot:su roll', MONDAY + 1)
    await bumpUsage(db, 'bot:su roll', MONDAY + 2)
    await bumpUsage(db, 'downtime:game', MONDAY + 3)
    await bumpUsage(db, 'bot:su roll', MONDAY + 7 * DAY)
    await bumpUsage(db, 'bot:su roll', MONDAY - 20 * 7 * DAY)
    const { weeks } = await readMetrics(db)
    expect(weeks).toEqual([
      { weekStart: MONDAY + 7 * DAY, counts: { 'bot:su roll': 1 } },
      { weekStart: MONDAY, counts: { 'bot:su roll': 2, 'downtime:game': 1 } },
    ])
  })
})

describe('the totals', () => {
  it('sum the account rooms, the Games and the servers on every read', async () => {
    const db = testDb()
    const now = MONDAY + 3 * DAY
    await putAccountTotals(db, {
      discordId: 'u-1',
      pilots: 2,
      mechs: 1,
      crawlers: 1,
      npcs: 0,
      patterns: 3,
    })
    await putAccountTotals(db, {
      discordId: 'u-2',
      pilots: 1,
      mechs: 1,
      crawlers: 0,
      npcs: 4,
      patterns: 0,
    })
    await putAccountTotals(db, {
      discordId: 'u-3',
      pilots: 9,
      mechs: 9,
      crawlers: 9,
      npcs: 9,
      patterns: 9,
    })
    await dropAccountTotals(db, 'u-3')
    await publishGame(db, 'g-1', {
      name: 'Together',
      mediatedBy: null,
      members: [
        { discordId: 'u-1', mediator: true },
        { discordId: 'u-2', mediator: false },
      ],
    })
    await publishGame(db, 'g-2', {
      name: 'Alone',
      mediatedBy: null,
      members: [{ discordId: 'u-1', mediator: true }],
      // A unit moved into a Game still counts.
      units: { pilots: 1, mechs: 0, crawlers: 2, npcs: 0 },
    })
    await touchGuild(db, 'guild-old', now - 30 * DAY)
    await touchGuild(db, 'guild-new', now - DAY)

    const { totals } = await readMetrics(db, now)
    expect(totals).toEqual({
      accounts: 2,
      pilots: 4,
      mechs: 2,
      crawlers: 3,
      npcs: 4,
      patterns: 3,
      games: 2,
      sharedGames: 1,
      botGuilds: 2,
      botGuildsThisWeek: 1,
    })
  })

  it("moves a server's last answer on by the hour, not by the command", async () => {
    const db = testDb()
    await touchGuild(db, 'g', 1000)
    await touchGuild(db, 'g', 2000)
    expect(db.sqlite.query('select last_seen_at from bot_guilds').get()).toEqual({
      last_seen_at: 1000,
    })
    await touchGuild(db, 'g', 1000 + DAY)
    expect(db.sqlite.query('select first_seen_at, last_seen_at from bot_guilds').get()).toEqual({
      first_seen_at: 1000,
      last_seen_at: 1000 + DAY,
    })
  })
})
