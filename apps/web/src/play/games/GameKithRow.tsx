/**
 * A Game's Kith table (ADR-069), on the Game's page under its roster: the
 * table run on Kith that the Organiser linked it to, when it next plays and
 * who is coming, and the member's own answer to that session. Kith keeps the
 * table's schedule and answers; this Game keeps its own roster and plays on
 * without Kith, so the row shows nothing while Kith is unread or unreachable.
 * Unlinked, the Organiser alone sees Kith's invitation, where Kith is bound.
 *
 * Kith's table is read on its own, not with the room's reads: a room change
 * says nothing about Kith, and re-asking Kith on every roll would flood it. It
 * is read once per linked table (the screen keys this row by it) and again from
 * each answer, keeping the last table Kith gave while it is away.
 */

import type { CSSProperties } from 'react'
import { createElement, useEffect, useState } from 'react'
import type { ManagedTable } from 'srdtown/kith'
import 'srdtown/ui/managed-by'
import 'srdtown/ui/managed-panel'
import { Segmented, SegmentedOption, toast } from '../../components/index'
import { failureMessage } from '../../lib/connection/useServerAction'
import { formatDateTime } from '../../lib/formatDate'
import { playGamesCopy } from '../../messages/play-games'
import { roomCall } from '../../replica/roomCalls'

type KithIntent = 'in' | 'maybe' | 'out'

/** The three answers, each said by its own key so the catalogue sees them (ADR-054). */
const ANSWERS: readonly { intent: KithIntent; label: () => string }[] = [
  { intent: 'in', label: () => playGamesCopy('kithIn') },
  { intent: 'maybe', label: () => playGamesCopy('kithMaybe') },
  { intent: 'out', label: () => playGamesCopy('kithOut') },
]

/** The answers sit in the panel's actions slot as they are. */
const ACTIONS = { display: 'contents' } satisfies CSSProperties

export function GameKithRow({
  gameId,
  campaignId,
  organizer,
  canWrite,
}: {
  gameId: string
  /** The Kith table the Game names (`games.get`'s `kithCampaignId`), or null. */
  campaignId: string | null
  organizer: boolean
  canWrite: boolean
}) {
  const [bound, setBound] = useState(false)
  const [table, setTable] = useState<ManagedTable | null>(null)
  const [sending, setSending] = useState(false)
  useEffect(() => {
    let live = true
    roomCall('games.kith', { gameId })
      .then((read) => {
        if (!live) return
        setBound(read.bound)
        setTable(read.table)
      })
      // Kith or the room away: the row stays as it is and the Game plays on.
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [gameId])
  if (campaignId === null) {
    return organizer && bound ? createElement('st-managed-by', { target: '_blank' }) : null
  }
  if (table === null) return null
  const next = table.next
  const answerable = next?.canAnswer === true && canWrite
  return createElement(
    'st-managed-panel',
    {
      heading: table.name,
      href: table.url,
      target: '_blank',
      ...(next === null
        ? {}
        : { when: formatDateTime(next.startsAt), datetime: new Date(next.startsAt).toISOString() }),
    },
    next === null
      ? null
      : playGamesCopy('kithTally', {
          in: String(next.tally.in),
          maybe: String(next.tally.maybe),
          out: String(next.tally.out),
        }),
    answerable ? (
      <span slot="actions" style={ACTIONS}>
        <Segmented label={playGamesCopy('kithYourAnswer', { session: next.title })} size="compact">
          {ANSWERS.map(({ intent, label }) => (
            <SegmentedOption
              key={intent}
              pressed={next.myIntent === intent}
              disabled={sending}
              onClick={async () => {
                setSending(true)
                try {
                  const read = await roomCall('games.kithAnswer', {
                    gameId,
                    sessionId: next.sessionId,
                    intent,
                  })
                  if (read.table !== null) setTable(read.table)
                } catch (error) {
                  toast.error(failureMessage(error, playGamesCopy('kithAnswerNotSaved')))
                } finally {
                  setSending(false)
                }
              }}
            >
              {label()}
            </SegmentedOption>
          ))}
        </Segmented>
      </span>
    ) : null
  )
}
