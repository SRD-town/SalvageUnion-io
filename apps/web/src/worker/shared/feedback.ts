/**
 * "Suggest or report" and `/su feedback` in the shared database (ADR-057): a
 * player's note waits here, then the hourly cron files it as a labelled
 * issue on the public SU-SRD repository, with no name on it.
 *
 * A note is written first and filed after, so a GitHub outage or a missing
 * token loses nothing: the next sweep files whatever is still waiting. The
 * text goes once filed, and the row once it is a day old, which is as long
 * as the five-a-day limit needs it.
 */

import type { FEEDBACK_REFUSAL, FeedbackKind, FeedbackSource } from 'game-domain/feedback'
import {
  FEEDBACK_DAILY_LIMIT,
  FEEDBACK_MAX,
  FEEDBACK_MIN,
  FEEDBACK_REPO,
  FEEDBACK_SOURCES,
} from 'game-domain/feedback'
import type { SweepResult } from 'kithtown/worker/feedback'
import { feedbackDesk } from 'kithtown/worker/feedback'
import type { SharedDb } from './db'

/** SU's desk: the kit's (`kithtown/worker/feedback`), filing into the public repository. */
const desk = feedbackDesk({
  repo: FEEDBACK_REPO,
  userAgent: 'salvageunion.io feedback',
  sources: FEEDBACK_SOURCES,
  min: FEEDBACK_MIN,
  max: FEEDBACK_MAX,
  dailyLimit: FEEDBACK_DAILY_LIMIT,
})

/** One note as it is sent: `sender` is the account or the Discord id, held for the limit alone. */
export type FeedbackNote = {
  sender: string
  source: FeedbackSource
  kind: FeedbackKind
  text: string
  /** The app path it was sent from (`pagePath`), or null. */
  page: string | null
}

/** Why a note was refused: its words for the sender are `FEEDBACK_REFUSAL[reason]`. */
export type FeedbackRefusal = keyof typeof FEEDBACK_REFUSAL

/** Check the note and the sender's day, and write it to wait for the sweep. */
export function acceptFeedback(
  db: SharedDb,
  note: FeedbackNote,
  now = Date.now()
): Promise<FeedbackRefusal | null> {
  return desk.accept(db, note, now)
}

/** Every note one sender sent: the account is going. */
export function dropFeedbackOf(db: SharedDb, senders: string[]): Promise<void> {
  return desk.dropOf(db, senders)
}

export type { SweepResult }

/**
 * The hourly sweep: delete filed rows a day old and notes that waited a week,
 * then file what is waiting with `token` (a token that may open issues on
 * `FEEDBACK_REPO`). Without a token nothing is filed and the notes wait.
 */
export function sweepFeedback(
  db: SharedDb,
  token: string | undefined,
  fetchImpl: (input: string, init?: RequestInit) => Promise<Response> = fetch,
  now = Date.now()
): Promise<SweepResult> {
  return desk.sweep(db, token, fetchImpl, now)
}
