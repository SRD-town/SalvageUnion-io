/**
 * GameKith — the Game's Kith.town section at the top of its rail (ADR-070).
 * Kith.town keeps the Game's schedule underneath: a Game made here gets its
 * Kith.town side on its own, so nobody pastes or links anything. Linked,
 * every member sees the kit's Kith section (`<st-campaign-card
 * variant="member">`, the same on every site): next session and who is
 * coming, their answer when they have a seat, the Discord channel, what is
 * coming up and the last recap, with a way onto kith.town. The Game's crew,
 * seats and play stay here: Kith.town away, the section says so and the Game
 * plays on.
 *
 * Every Game's page says it is powered by kith.town (Jrvs, Dec 15), linked or not.
 */

import type { CampaignCardAnswerDetail } from 'kithtown/ui/react/campaign-card'
import { CampaignCard, memberCampaign } from 'kithtown/ui/react/campaign-card'
import { useCallback, useEffect, useState } from 'react'
import { FieldError } from '../../components/app'
import { Button, InlineRef, SlabSection, Text } from '../../components/index'
import { useConfirm } from '../../components/shared/useConfirm'
import { useServerAction } from '../../lib/connection/useServerAction'
import { playKithCopy } from '../../messages/play-kith'
import type { GameCallResult } from '../../replica/roomCalls'
import { roomCall, useGamesCall } from '../../replica/roomCalls'
import { HUB_BODY } from './hubStyles.model'

/** Where a Game not yet on Kith.town points. */
const KITH_HOME = 'https://kith.town/'

type Side = GameCallResult<'kith.table'>

/** Loads the kit's element; a failed load (a stale deploy) leaves the wrapper's plain host. */
function define(): Promise<unknown> {
  return import('kithtown/ui/campaign-card').catch(() => undefined)
}

/**
 * The Game's Kith side, read once when the page opens and again after its own
 * Kith answers, never on every room change: each read asks Kith, and a table at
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
  // Owned here, not by the button: taking the Game off removes the button mid-close.
  const { confirm, dialog } = useConfirm()
  // Nothing while unknown: a section that could only guess.
  if (side === undefined) return null
  const { campaignId, table } = side
  const powered = (
    <Text variant="hint">
      <InlineRef href={table?.url ?? KITH_HOME} target="_blank" rel="noopener">
        {playKithCopy('poweredByKith')}
      </InlineRef>
    </Text>
  )
  // Linked or still waiting on Kith, the Mediator can take it off Kith.town for good.
  const control = mediator && side.off !== true && (
    <KithUnlink gameId={gameId} confirm={confirm} onUnlinked={setSide} />
  )
  // One place for the dialog whichever branch shows, so taking the Game off never moves it.
  const body =
    table !== null ? (
      <>
        <KithSection gameId={gameId} table={table} onAnswered={setSide} />
        {powered}
        {control}
      </>
    ) : (
      <SlabSection
        as="h2"
        id="kith-heading"
        title={playKithCopy('kith')}
        panel
        bodyStyle={HUB_BODY}
      >
        {campaignId !== null && <Text variant="note">{playKithCopy('kithCantBeReached')}</Text>}
        {side.off === true && <Text variant="note">{playKithCopy('offKith')}</Text>}
        {control}
        {powered}
      </SlabSection>
    )
  return (
    <>
      {body}
      {dialog}
    </>
  )
}

/**
 * The Mediator's one Kith.town control: take the Game off Kith.town (asked
 * first), linked or not yet linked (Kith links it once they sign in there). It then plays on here alone; its schedule and recaps stay on
 * Kith.town. Nothing to link by hand: a new Game gets its Kith.town side on its own.
 */
function KithUnlink({
  gameId,
  confirm,
  onUnlinked,
}: {
  gameId: string
  confirm: ReturnType<typeof useConfirm>['confirm']
  onUnlinked: (side: Side) => void
}) {
  const unlink = useGamesCall('kith.link', { gameId } as never)
  return (
    <Button
      size="compact"
      onClick={() =>
        confirm({
          title: playKithCopy('unlinkTitle'),
          body: [playKithCopy('unlinkBody'), playKithCopy('unlinkUndo')],
          confirmLabel: playKithCopy('unlink'),
          pendingLabel: playKithCopy('unlinking'),
          tone: 'danger',
          failure: playKithCopy('unlinkDidNotLand'),
          onConfirm: async () => {
            onUnlinked((await unlink({ gameId, link: null, off: true } as never)) as Side)
          },
        })
      }
    >
      {playKithCopy('unlink')}
    </Button>
  )
}

/** The kit's Kith section for this Game's table; an answer goes to Kith.town through the Game. */
function KithSection({
  gameId,
  table,
  onAnswered,
}: {
  gameId: string
  table: NonNullable<Side['table']>
  onAnswered: (side: Side) => void
}) {
  useEffect(() => {
    void define()
  }, [])
  const write = useGamesCall('kith.answer', { gameId } as never)
  const send = useCallback(
    async (args: Parameters<typeof write>[0]) => {
      const side = (await write(args)) as Side
      onAnswered(side)
      return side
    },
    [write, onAnswered]
  )
  const answer = useServerAction(send, { failure: playKithCopy('answerDidNotLand') })
  const next = table.next
  // A pick dropped while one is saving: drawn again, so the card shows the saved answer.
  const [, redraw] = useState(0)
  const onStAnswer = useCallback(
    (event: CustomEvent<CampaignCardAnswerDetail>) => {
      if (next === null || answer.pending) {
        redraw((n) => n + 1)
        return
      }
      void answer.run({ sessionId: next.sessionId, intent: event.detail.answer })
    },
    [next, answer]
  )
  return (
    <section aria-labelledby="kith-heading">
      <h2 id="kith-heading" className="su-sr-only">
        {playKithCopy('kith')}
      </h2>
      <CampaignCard variant="member" campaign={memberCampaign(table)} onStAnswer={onStAnswer} />
      <FieldError>{answer.error}</FieldError>
    </section>
  )
}
