/**
 * GameKith — "Kith" on a Game's own page (ADR-070): the table on Kith, the
 * campaign hub, that keeps this Game's schedule. Linked, every member sees
 * its next session with who is coming, answers it from here when they have a
 * seat there, and reads the last few recaps written on Kith. The Mediator
 * pastes a kith.town table's address to link it, or unlinks it. The Game's
 * crew, seats and play stay here: Kith away, the section says so and the
 * Game plays on.
 *
 * Every Game's page says it is powered by kith.town (Jrvs, Dec 15), linked or not.
 */

import type { ManagedTable } from 'kithtown/client'
import { kithCampaignUrl } from 'kithtown/client'
import type { CSSProperties } from 'react'
import { useCallback, useEffect, useId, useState } from 'react'
import { FieldError } from '../../components/app'
import {
  Button,
  Field,
  InlineRef,
  Input,
  Segmented,
  SegmentedOption,
  SlabSection,
  Text,
  tokens,
} from '../../components/index'
import { useServerAction } from '../../lib/connection/useServerAction'
import { formatDateTime } from '../../lib/formatDate'
import { playKithCopy } from '../../messages/play-kith'
import type { GameCallResult } from '../../replica/roomCalls'
import { roomCall, useGamesCall } from '../../replica/roomCalls'
import { HUB_BODY } from './hubStyles.model'

const { space } = tokens

/** Kith's times are unix seconds. */
const SECOND = 1000

/** Where a Game not yet on Kith is invited to go. */
const KITH_HOME = 'https://kith.town/'

const ROW = {
  alignItems: 'center',
  display: 'flex',
  flexWrap: 'wrap',
  gap: space[8],
} satisfies CSSProperties

const RECAP = { margin: 0 } satisfies CSSProperties

/** The answers to a session, each with its words. */
const INTENTS = [
  { intent: 'in', label: () => playKithCopy('in') },
  { intent: 'maybe', label: () => playKithCopy('maybe') },
  { intent: 'out', label: () => playKithCopy('out') },
] as const

const when = (seconds: number) => formatDateTime(seconds * SECOND)

/** A Kith write for this Game, whose answer is the Game's Kith side as it now stands. */
function useKithWrite<N extends 'kith.link' | 'kith.answer'>(
  name: N,
  gameId: string,
  then: (side: Side) => void
) {
  const write = useGamesCall(name, { gameId } as never)
  return useCallback(
    async (args: Parameters<typeof write>[0]) => {
      const side = (await write(args)) as Side
      then(side)
      return side
    },
    [write, then]
  )
}

type Side = GameCallResult<'kith.table'>

/**
 * The Game's Kith side, read once when the page opens and again after its own
 * Kith writes, never on every room change: each read asks Kith, and a table at
 * play changes its rooms many times a minute. Undefined until read.
 */
function useKithSide(gameId: string) {
  const [side, setSide] = useState<Side | undefined>(undefined)
  useEffect(() => {
    let live = true
    roomCall('kith.table', { gameId }).then(
      (read) => {
        if (live) setSide(read)
        // A seated player's pilot goes on their Kith seat, after the table is drawn.
        if (read.table?.member) void roomCall('kith.character', { gameId }).catch(() => undefined)
      },
      // Not in the Game, or the call failed: no section to show.
      () => live && setSide(undefined)
    )
    return () => {
      live = false
    }
  }, [gameId])
  return [side, setSide] as const
}

export function GameKith({ gameId, mediator }: { gameId: string; mediator: boolean }) {
  const [side, setSide] = useKithSide(gameId)
  // Nothing while unknown: a section that could only guess.
  if (side === undefined) return null
  const { campaignId, table } = side
  return (
    <SlabSection as="h2" id="kith-heading" title={playKithCopy('kith')} panel bodyStyle={HUB_BODY}>
      {table !== null ? (
        <KithTable gameId={gameId} table={table} onAnswered={setSide} />
      ) : campaignId !== null ? (
        <Text variant="note">{playKithCopy('kithCantBeReached')}</Text>
      ) : null}
      {mediator && (
        <KithLink
          key={campaignId ?? ''}
          gameId={gameId}
          campaignId={campaignId}
          onLinked={setSide}
        />
      )}
      <Text variant="hint">
        <InlineRef href={table?.url ?? KITH_HOME} target="_blank" rel="noopener">
          {playKithCopy('poweredByKith')}
        </InlineRef>
      </Text>
    </SlabSection>
  )
}

/** The table on Kith: its name, next session and tally, your answer, and the last recaps. */
function KithTable({
  gameId,
  table,
  onAnswered,
}: {
  gameId: string
  table: ManagedTable
  onAnswered: (side: Side) => void
}) {
  const answer = useServerAction(useKithWrite('kith.answer', gameId, onAnswered), {
    failure: playKithCopy('answerDidNotLand'),
  })
  const next = table.next
  return (
    <>
      <Text>
        <InlineRef href={table.url} target="_blank" rel="noopener">
          {table.name}
        </InlineRef>
      </Text>
      {next === null ? (
        <Text variant="note">{playKithCopy('noSessionScheduled')}</Text>
      ) : (
        <>
          <Text>
            {playKithCopy('nextSession', { when: when(next.startsAt) })}{' '}
            {playKithCopy('tally', {
              in: next.tally.in,
              maybe: next.tally.maybe,
              out: next.tally.out,
            })}
          </Text>
          {next.canAnswer && (
            <Segmented label={playKithCopy('yourAnswer')} size="compact">
              {INTENTS.map(({ intent, label }) => (
                <SegmentedOption
                  key={intent}
                  pressed={next.myIntent === intent}
                  disabled={answer.pending}
                  onClick={() => void answer.run({ sessionId: next.sessionId, intent })}
                >
                  {label()}
                </SegmentedOption>
              ))}
            </Segmented>
          )}
          <FieldError>{answer.error}</FieldError>
        </>
      )}
      <Recaps table={table} />
    </>
  )
}

/** The last few played sessions on Kith that have recaps, newest first. */
function Recaps({ table }: { table: ManagedTable }) {
  const written = table.recent.filter((session) => session.recaps.length > 0)
  if (written.length === 0) return null
  return written.map((session) => (
    <section
      key={session.sessionId}
      aria-label={playKithCopy('recapOf', { when: when(session.startsAt) })}
    >
      <Text variant="hint">
        {session.title ?? playKithCopy('sessionOn', { when: when(session.startsAt) })}
      </Text>
      {session.recaps.map((recap) => (
        <blockquote key={`${recap.author.id}-${recap.writtenAt}`} style={RECAP}>
          <Text>{recap.body}</Text>
          <Text variant="hint">{recap.author.name}</Text>
        </blockquote>
      ))}
    </section>
  ))
}

/** The Mediator's side: link this Game to a table they run on Kith, or unlink it. */
function KithLink({
  gameId,
  campaignId,
  onLinked,
}: {
  gameId: string
  campaignId: string | null
  onLinked: (side: Side) => void
}) {
  const id = useId()
  const [draft, setDraft] = useState(campaignId === null ? '' : kithCampaignUrl(campaignId))
  const link = useServerAction(useKithWrite('kith.link', gameId, onLinked), {
    failure: playKithCopy('linkDidNotLand'),
  })
  return (
    <>
      {campaignId === null && <Text variant="note">{playKithCopy('runItOnKith')}</Text>}
      <Field label={playKithCopy('kithTableAddress')} htmlFor={`${id}-kith`}>
        <Input
          id={`${id}-kith`}
          value={draft}
          placeholder="https://kith.town/table/campaign/…"
          disabled={link.pending}
          onChange={(e) => setDraft(e.target.value)}
        />
      </Field>
      <div style={ROW}>
        <Button
          variant="ink"
          size="compact"
          disabled={link.pending || draft.trim() === ''}
          onClick={() => void link.run({ link: draft.trim() })}
        >
          {playKithCopy('link')}
        </Button>
        {campaignId !== null && (
          <Button
            size="compact"
            disabled={link.pending}
            onClick={() => void link.run({ link: null })}
          >
            {playKithCopy('unlink')}
          </Button>
        )}
      </div>
      <FieldError>{link.error}</FieldError>
    </>
  )
}
