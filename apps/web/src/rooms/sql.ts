/**
 * The slice of SQLite a room uses, so its logic is plain TypeScript: Durable
 * Object storage in the Worker (`storageSql`), `bun:sqlite` in tests. The
 * kit's (`kithtown/worker/rooms`), under the names the rooms use.
 */

import type { RoomRow, RoomValue } from 'kithtown/worker/rooms'

export type { RoomSql } from 'kithtown/worker/rooms'
export type SqlValue = RoomValue
export type SqlRow = RoomRow
