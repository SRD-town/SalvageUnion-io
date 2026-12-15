/**
 * A Game run on Kith (ADR-069): what the Games calls `games.linkKith`,
 * `games.kith` and `games.kithAnswer` ask Kith, through its gateway (`KITH`)
 * as the player. Kith never changes a Game; unbound or unreachable, it shows
 * nothing and the Game plays on.
 */

import type { KithBinding, ManagedTable } from 'srdtown/kith'
import { KithError, kithCampaignId, kithGateway, managedTable } from 'srdtown/kith'
import { RoomRefusal } from '../../rooms/refusal'

/** A member's answer to the linked table's next session. */
export type KithAnswer = { sessionId: string; intent: 'in' | 'maybe' | 'out' }

/** What linking a Game to Kith, or answering its table there, refuses with. */
const KITH_REFUSALS = {
  notALink: 'That is not a Kith table’s address: copy it from the table’s page on kith.town',
  unreachable: 'Kith can’t be reached just now: try again in a moment',
  notFound: 'Kith has no such table you can see, or can’t be reached just now',
  notYours: 'Only someone who runs that table on Kith can link a Game to it',
  notLinked: 'This Game is not linked to a Kith table',
  notNext: 'That is not the Kith table’s next session',
} as const

/**
 * The campaign id a pasted link names, once Kith says the player runs that
 * table; null for a blank link, which unlinks. Refuses anything else.
 */
export async function kithLinkFor(
  kith: KithBinding | undefined,
  discordId: string,
  link: string | null
): Promise<string | null> {
  const text = link?.trim() ?? ''
  if (text === '') return null
  const campaignId = kithCampaignId(text)
  if (campaignId === undefined) throw new RoomRefusal(KITH_REFUSALS.notALink)
  if (kith === undefined) throw new RoomRefusal(KITH_REFUSALS.unreachable)
  const table = await managedTable(kithGateway(kith, discordId), campaignId).catch(() => null)
  if (table === null) throw new RoomRefusal(KITH_REFUSALS.notFound)
  if (!table.runs) throw new RoomRefusal(KITH_REFUSALS.notYours)
  return table.campaignId
}

/** The linked table as the player sees it on Kith: null with none linked, Kith unbound or away. */
export async function kithTableFor(
  kith: KithBinding | undefined,
  discordId: string,
  campaignId: string | null
): Promise<ManagedTable | null> {
  if (campaignId === null || kith === undefined) return null
  return managedTable(kithGateway(kith, discordId), campaignId).catch(() => null)
}

/**
 * The player's answer to the linked table's next session (only that one),
 * then the table again. Kith decides whether they have a seat to answer from.
 */
export async function kithAnswerFor(
  kith: KithBinding | undefined,
  discordId: string,
  campaignId: string | null,
  answer: KithAnswer
): Promise<ManagedTable | null> {
  if (campaignId === null) throw new RoomRefusal(KITH_REFUSALS.notLinked)
  if (kith === undefined) throw new RoomRefusal(KITH_REFUSALS.unreachable)
  const client = kithGateway(kith, discordId)
  const table = await kithTableFor(kith, discordId, campaignId)
  if (table === null) throw new RoomRefusal(KITH_REFUSALS.unreachable)
  if (table.next?.sessionId !== answer.sessionId) throw new RoomRefusal(KITH_REFUSALS.notNext)
  try {
    await client.rsvp(answer.sessionId, { intent: answer.intent })
  } catch (error) {
    // Kith's own refusal is said as it is; a dropped connection is Kith away.
    throw new RoomRefusal(error instanceof KithError ? error.message : KITH_REFUSALS.unreachable)
  }
  return kithTableFor(kith, discordId, campaignId)
}
