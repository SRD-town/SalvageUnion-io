/**
 * Homebrew in the shared database (ADR-061): the listing the SRD's
 * pages read, and its reports and takedowns, on the kit's pack shelf
 * (`kithtown/worker/packs`) over SU's own tables, which keep their names.
 *
 * - **Listed is a row.** A pattern's account room writes it while the
 *   pattern is shared by link AND on the Reference, and drops it when either
 *   opt-in goes (`roomRows.ts`).
 * - **Hidden outlives sharing.** A takedown is its own row
 *   (`homebrew_moderation`), so unsharing and sharing again does not undo it.
 * - **Who may** report or moderate is the caller's to check (a signed-in
 *   reader, a site admin); these functions keep the rows.
 */

import type { ReportRefusal } from 'kithtown'
import { REPORT_REASON_MAX } from 'kithtown'
import type { PackShelf } from 'kithtown/worker/packs'
import { packShelf } from 'kithtown/worker/packs'
import type { HomebrewRow } from '../../lib/homebrew/endpoint'
import type { SharedDb } from './db'

export type { ReportRefusal } from 'kithtown'
export { REPORT_REASON_MAX }

/** SU's shelf: its tables as ADR-061 named them, a pattern by `app_id`, grouped by chassis. */
const HOMEBREW_SHELF = {
  tables: {
    listings: 'homebrew_patterns',
    reports: 'homebrew_reports',
    moderation: 'homebrew_moderation',
  },
  key: 'app_id',
  group: 'chassis_ref',
} as const

/** The shelf over the shared database. */
export function homebrewShelf(db: SharedDb): PackShelf {
  return packShelf(db, HOMEBREW_SHELF)
}

/** Every listed pattern not hidden, newest share first, or one chassis's. */
export async function homebrewPatterns(db: SharedDb, chassisRef?: string): Promise<HomebrewRow[]> {
  const listed = await homebrewShelf(db).listed(chassisRef)
  return listed.map(({ id, body, madeBy, sharedAt }) => ({ appId: id, body, madeBy, sharedAt }))
}

/** Where one pattern stands, for its page: the reader's own report and the takedown. */
export function homebrewStanding(
  db: SharedDb,
  appId: string,
  readerId: string | null
): Promise<{ listed: boolean; hidden: boolean; reported: boolean; ownerId: string | null }> {
  return homebrewShelf(db).standing(appId, readerId)
}

/** Each refusal as the reader reads it */
export const REPORT_REFUSALS: Record<ReportRefusal, string> = {
  'not-listed': 'That pattern is not shared as homebrew',
  own: 'You cannot report your own homebrew',
  empty: 'Say what is wrong with it',
  'too-long': `Keep the reason under ${REPORT_REASON_MAX} characters`,
}

/**
 * Report a listed pattern, with a reason. One report per reader: reporting
 * again replaces the reason. Never your own, never a hidden one.
 */
export function reportHomebrew(
  db: SharedDb,
  report: { appId: string; reporterId: string; reason: string },
  now = Date.now()
): Promise<ReportRefusal | null> {
  return homebrewShelf(db).report(
    { id: report.appId, reporterId: report.reporterId, reason: report.reason },
    now
  )
}

/** Hide a pattern, which settles its reports, or put it back. A site admin's act. */
export function setHomebrewHidden(db: SharedDb, appId: string, hidden: boolean, now = Date.now()) {
  return homebrewShelf(db).setHidden(appId, hidden, now)
}

/** Clear a pattern's reports and leave it shown. A site admin's act. */
export function dismissHomebrewReports(db: SharedDb, appId: string) {
  return homebrewShelf(db).dismiss(appId)
}

/** One pattern as a site admin reviews it. */
export type Moderated = {
  appId: string
  name: string
  madeBy: string
  reportCount: number
  /** The newest reasons first. */
  reasons: string[]
  hiddenAt: number | null
}

/**
 * The site admin's queue: listed patterns with open reports, most reported
 * first, and the listed patterns taken down, newest first.
 */
export async function homebrewModeration(
  db: SharedDb
): Promise<{ reported: Moderated[]; hidden: Moderated[] }> {
  const { reported, hidden } = await homebrewShelf(db).queue()
  const of = ({ id, ...rest }: (typeof reported)[number]): Moderated => ({ appId: id, ...rest })
  return { reported: reported.map(of), hidden: hidden.map(of) }
}
