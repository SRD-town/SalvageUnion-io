import { bit } from '../../rooms/game/store'
import type {
  Published,
  PublishedCrewPattern,
  PublishedPattern,
  PublishedRoster,
  PublishedSheet,
} from '../../rooms/publish'
import type { SharedDb, SharedStatement } from './db'
import { homebrewShelf } from './homebrew'

/** The shared database a Worker's or room's `env` binds as `SHARED`, if it does. */
export function sharedDb(env: unknown): SharedDb | undefined {
  return (env as { SHARED?: SharedDb }).SHARED
}

/**
 * A room's rows in the shared database, kept in step with the room
 * (`../../rooms/publish.ts`): after every change the room asks again, and its
 * whole set is written in one batch, so a share, an edit and an unshare all
 * land the same way.
 *
 * - **One write at a time.** A change while a write is out queues one more
 *   write, of whatever is true by then.
 * - **Nothing to say twice.** Only a row that differs from what the room's
 *   last write that landed held is written again, and the deletes run only
 *   when the set held changed; a change that moves no row writes nothing.
 *   The memory is the room object's, so a woken room writes its set once.
 * - **Not left behind.** A write that fails is reported and handed to
 *   `failed`, so the room can write its rows again later (its alarm): every
 *   reader, account deletion among them, trusts these rows.
 * - **Only its own.** A room deletes the public sheets it wrote (`room`) and
 *   no longer holds, so a unit that moved keeps the row its new room wrote;
 *   a maker's Homebrew listings and crew patterns are their account room's
 *   alone, and a Game's row, members and invite its Game room's.
 *
 * The rows are `apps/web/migrations`'s; the readers are this folder's.
 */
export class RoomPublisher {
  private writing: Promise<void> | null = null
  private again = false
  /** Each row the last write that landed held, by key, as it was written. */
  private written = new Map<string, string>()

  constructor(
    private readonly db: SharedDb | undefined,
    /** `account:<discord id>` or `game:<game id>`: the rows' `room`. */
    private readonly room: string,
    /** The Shelf's player, whose Homebrew listings these are; none for a Game. */
    private readonly maker: string | null,
    private readonly rowsOf: () => Published,
    /** A write after a change failed: the room's to try again later; unset, nobody tries. */
    private readonly failed?: () => void
  ) {}

  /** After a change: write the room's rows, now or after the write that is out. */
  changed(): Promise<void> {
    if (this.writing !== null) {
      this.again = true
      return this.writing
    }
    this.writing = this.drain().finally(() => {
      this.writing = null
    })
    return this.writing
  }

  /** Write the room's rows now, whatever was written before; the counts written. */
  async republish(): Promise<{ sheets: number; homebrew: number }> {
    this.written.clear()
    const rows = this.rowsOf()
    await this.write(rows)
    return { sheets: rows.sheets.length, homebrew: rows.homebrew.length }
  }

  private async drain(): Promise<void> {
    do {
      this.again = false
      try {
        await this.write(this.rowsOf())
      } catch (error) {
        console.error('publishing a room failed', this.room, error)
        this.failed?.()
      }
    } while (this.again)
  }

  private async write(rows: Published): Promise<void> {
    const db = this.db
    if (db === undefined) return
    const crew = rows.crew ?? []
    const now = new Map(rowKeys(rows, this.maker !== null))
    const changed = (key: string) => this.written.get(key) !== now.get(key)
    if (![...now.keys(), ...this.written.keys()].some(changed)) return
    await db.batch([
      ...sheetStatements(
        db,
        this.room,
        rows.sheets.filter((row) => changed(sheetKey(row))),
        changed(HELD_SHEETS) ? rows.sheets : null,
        Date.now()
      ),
      ...(this.maker === null
        ? []
        : [
            ...homebrewStatements(
              db,
              this.maker,
              rows.homebrew.filter((row) => changed(`homebrew:${row.appId}`)),
              changed(HELD_HOMEBREW) ? rows.homebrew : null
            ),
            ...crewStatements(
              db,
              this.maker,
              crew.filter((row) => changed(`crew:${row.appId}`)),
              changed(HELD_CREW) ? crew : null
            ),
          ]),
      ...(rows.roster === undefined || !changed(ROSTER)
        ? []
        : rosterStatements(db, rows.roster, Date.now())),
    ])
    this.written = now
  }
}

const HELD_SHEETS = 'held:sheets'
const HELD_HOMEBREW = 'held:homebrew'
const HELD_CREW = 'held:crew'
const ROSTER = 'roster'

const sheetKey = (row: PublishedSheet) => `sheet:${row.kind}:${row.appId}`

/** Every row the room holds, by key, as it would be written; and each set held, as its keys. */
function* rowKeys(rows: Published, maker: boolean): Generator<[string, string]> {
  for (const row of rows.sheets) yield [sheetKey(row), JSON.stringify(row)]
  yield [HELD_SHEETS, JSON.stringify(rows.sheets.map(sheetKey))]
  if (maker) {
    const crew = rows.crew ?? []
    for (const row of rows.homebrew) yield [`homebrew:${row.appId}`, JSON.stringify(row)]
    yield [HELD_HOMEBREW, JSON.stringify(rows.homebrew.map((row) => row.appId))]
    for (const row of crew) yield [`crew:${row.appId}`, JSON.stringify(row)]
    yield [HELD_CREW, JSON.stringify(crew.map((row) => row.appId))]
  }
  if (rows.roster !== undefined) yield [ROSTER, JSON.stringify(rows.roster)]
}

/**
 * The public sheets to write, tagged with the room; with `held` (the whole set,
 * when it changed), every other the room wrote, deleted.
 */
function sheetStatements(
  db: SharedDb,
  room: string,
  rows: readonly PublishedSheet[],
  held: readonly PublishedSheet[] | null,
  now: number
): SharedStatement[] {
  const upsert = db.prepare(
    `insert into public_sheets (kind, app_id, owner_id, page, preview, created_at, updated_at, room)
     values (?1, ?2, ?3, ?4, ?5, ?6, ?6, ?7)
     on conflict (kind, app_id) do update set
       owner_id = excluded.owner_id, page = excluded.page, preview = excluded.preview,
       updated_at = excluded.updated_at, room = excluded.room`
  )
  return [
    ...rows.map((row) =>
      upsert.bind(
        row.kind,
        row.appId,
        row.ownerId,
        JSON.stringify(row.page),
        JSON.stringify(row.preview),
        now,
        room
      )
    ),
    ...(held === null
      ? []
      : [
          db
            .prepare(
              `delete from public_sheets where room = ?1
               and kind || ':' || app_id not in (select value from json_each(?2))`
            )
            .bind(room, JSON.stringify(held.map((row) => `${row.kind}:${row.appId}`))),
        ]),
  ]
}

/** The listings to write; with `held`, every other the maker listed, deleted. Moderation stays. */
function homebrewStatements(
  db: SharedDb,
  maker: string,
  rows: readonly PublishedPattern[],
  held: readonly PublishedPattern[] | null
): SharedStatement[] {
  const shelf = homebrewShelf(db)
  return [
    ...rows.map((row) =>
      shelf.list({
        id: row.appId,
        ownerId: row.ownerId,
        group: row.chassisRef,
        name: row.name,
        body: row.body,
        madeBy: row.madeBy,
        sharedAt: row.sharedAt,
      })
    ),
    ...deleteUnheld(db, 'homebrew_patterns', maker, held),
  ]
}

/** A Game's row, its members and its current invite, rewritten whole; all three gone with the Game. */
function rosterStatements(db: SharedDb, roster: PublishedRoster, now: number): SharedStatement[] {
  const { gameId, game } = roster
  const clear = [
    db.prepare('delete from invites where game_id = ?1').bind(gameId),
    db.prepare('delete from memberships where game_id = ?1').bind(gameId),
  ]
  if (game === null) {
    return [
      ...clear,
      // A Game that ended is linked to no Kith table (ADR-070).
      db.prepare('delete from kith_links where game_id = ?1').bind(gameId),
      db.prepare('delete from kith_provisions where game_id = ?1').bind(gameId),
      db.prepare('delete from kith_adoptions where game_id = ?1').bind(gameId),
      db.prepare('delete from kith_seat_removals where game_id = ?1').bind(gameId),
      db.prepare('delete from kith_seat_asks where game_id = ?1').bind(gameId),
      db.prepare('delete from kith_unlinked where game_id = ?1').bind(gameId),
      db.prepare('delete from kith_hidden where game_id = ?1').bind(gameId),
      db.prepare('delete from games where game_id = ?1').bind(gameId),
    ]
  }
  const member = db.prepare(
    // `organizer` is the retired Organiser flag (ADR-030 §3): never read, it copies `mediator`
    // so a Worker rolled back to the Organiser code still has someone to run each Game.
    'insert into memberships (game_id, discord_id, mediator, organizer) values (?1, ?2, ?3, ?3)'
  )
  return [
    db
      .prepare(
        `insert into games (game_id, name, mediated_by, updated_at, pilots, mechs, crawlers, npcs, description)
         values (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
         on conflict (game_id) do update set
           name = excluded.name, mediated_by = excluded.mediated_by, updated_at = excluded.updated_at,
           description = excluded.description,
           pilots = excluded.pilots, mechs = excluded.mechs, crawlers = excluded.crawlers,
           npcs = excluded.npcs`
      )
      .bind(
        gameId,
        game.name,
        game.mediatedBy,
        now,
        game.units.pilots,
        game.units.mechs,
        game.units.crawlers,
        game.units.npcs,
        game.description ?? null
      ),
    ...clear,
    ...game.members.map((m) => member.bind(gameId, m.discordId, bit(m.mediator))),
    ...(game.invite === null
      ? []
      : [
          db
            .prepare('insert into invites (code, game_id, created_at) values (?1, ?2, ?3)')
            .bind(game.invite, gameId, now),
        ]),
  ]
}

/** The crew patterns to write; with `held`, every other the maker shared, deleted. */
function crewStatements(
  db: SharedDb,
  maker: string,
  rows: readonly PublishedCrewPattern[],
  held: readonly PublishedCrewPattern[] | null
): SharedStatement[] {
  const upsert = db.prepare(
    `insert into crew_patterns (app_id, owner_id, game_id, body, made_by, shared_at)
     values (?1, ?2, ?3, ?4, ?5, ?6)
     on conflict (app_id) do update set
       owner_id = excluded.owner_id, game_id = excluded.game_id, body = excluded.body,
       made_by = excluded.made_by, shared_at = excluded.shared_at`
  )
  return [
    ...rows.map((row) =>
      upsert.bind(
        row.appId,
        row.ownerId,
        row.gameId,
        JSON.stringify(row.body),
        row.madeBy,
        row.sharedAt
      )
    ),
    ...deleteUnheld(db, 'crew_patterns', maker, held),
  ]
}

/** With the maker's whole set held (when it changed), the delete of every row of theirs outside it. */
function deleteUnheld(
  db: SharedDb,
  table: 'homebrew_patterns' | 'crew_patterns',
  maker: string,
  held: readonly { appId: string }[] | null
): SharedStatement[] {
  if (held === null) return []
  return [
    db
      .prepare(
        `delete from ${table} where owner_id = ?1
         and app_id not in (select value from json_each(?2))`
      )
      .bind(maker, JSON.stringify(held.map((row) => row.appId))),
  ]
}
