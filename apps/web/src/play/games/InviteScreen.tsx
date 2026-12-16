import { useNavigate } from '@tanstack/react-router'
import { invitePath } from 'game-domain/entityKinds'
import type { CSSProperties } from 'react'
import { useEffect, useRef } from 'react'
import { SignInControl } from '../../build/account/SignInControl'
import { FieldError, PageShell } from '../../components/app'
import { Button, Callout, ChapterBand, Text, TitledBox, tokens } from '../../components/index'
import { useServerAction } from '../../lib/connection/useServerAction'
import type { InvitePreviewAnswer } from '../../lib/linkPreview/previewSummary'
import { PAGE_MEASURE } from '../../lib/pageMeasure'
import { useInvitePreview } from '../../lib/sharing/reads'
import { playGamesCopy } from '../../messages/play-games'
import { useGamesCall } from '../../replica/roomCalls'
import { useSync } from '../../replica/syncContext'
import { TableNameField } from './TableNameField'
import { useTableName } from './useTableName'

/**
 * `/play/invite/$token` — a Game's invite URL, in Play (ADR-052 §4): Play's band
 * and mode tab. A Game is joined from its link, never a typed code, and joins
 * you as a player.
 *
 * Signed-out is the **expected** state here, not an edge case: the whole point
 * of a link is that you can hand it to someone who has no account yet. So the
 * page describes the invitation *before* asking for a sign-in, and a dead link
 * says so without ever prompting one — being asked to authenticate only to find
 * out the link expired is the worst version of this screen. (A dead link does
 * offer a plain sign-in beside "Back to your Games", as a way on once it has
 * said the link is dead; it is never "Sign in to join".)
 *
 * Opening one signs you in if needed and joins that Game. "Sign in to join"
 * sends Discord's round trip back here with `?join=1`, and the page joins on
 * arrival: the press that started the sign-in was the decision, so asking for a
 * second press would only be asking twice. A visitor who arrives already signed
 * in presses Join once. Either way, joining opens the Game's own page in Play
 * (`/campaigns/$gameId`).
 *
 * The token lives in the URL rather than in `sessionStorage`, so it survives the
 * OAuth round trip and still works when pasted into a different browser.
 *
 * Old `/join/:code` links from Discord history land here too (the Worker 301s
 * them, `src/lib/redirects.ts`): the Game's current code joins like
 * any link, and any other code gets the same explanation of invite links.
 */

const ACTIONS = { display: 'flex', flexWrap: 'wrap', gap: tokens.space[8] } satisfies CSSProperties

/** The invite's words, a step up from the body's. */
const WORDS = { fontSize: 'var(--text-readout)' } satisfies CSSProperties

/** The Game's own description, a paragraph under the invitation. */
const DESCRIPTION = { display: 'block', marginTop: tokens.space[8] } satisfies CSSProperties

/**
 * The page column: an invitation is a short read, so it does not span the
 * hub's width. It stands in the middle of the room under the band, a size up,
 * its type a step up in `.su-invite`.
 */
const COLUMN = {
  display: 'flex',
  flex: '1 1 auto',
  flexDirection: 'column',
  justifyContent: 'center',
  maxWidth: '42rem',
  width: '100%',
} satisfies CSSProperties

/** How invites work, for a dead link and for a typed code from before links. */
const HOW_INVITES_WORK = playGamesCopy('howInvitesWork')

const DEAD_HEADLINE = playGamesCopy('inviteLinkDoesNotWork')

const DEAD_ASK = playGamesCopy('inviteLinkAskAgain')

const BACK = { href: '/campaigns/', label: playGamesCopy('play') }

/**
 * A dead link's ways on: back to Play's hub, the page's one rust act with a
 * full touch target and, signed out, a sign-in beside it, outlined and second
 * (r8 C7, LG8-21). That sign-in is a way on, not a prompt: the page has
 * already said the link is dead, and signing in lands on your Games rather
 * than pretending it could still join.
 */
function Back({ signIn = false }: { signIn?: boolean }) {
  return (
    <div style={ACTIONS}>
      <Button href={BACK.href} back variant="primary" size="full">
        {BACK.label}
      </Button>
      {signIn && <SignInControl redirectTo={BACK.href} size="full" variant="default" />}
    </div>
  )
}

/** A link that cannot be used, and what to do instead. */
function DeadLink({
  headline,
  ask,
  signIn = false,
}: {
  headline: string
  ask: string
  /** The visitor is signed out: offer a sign-in beside the way back. */
  signIn?: boolean
}) {
  return (
    <TitledBox title={headline}>
      <Text variant="hint" style={WORDS}>
        {ask}
      </Text>
      <Text variant="hint" style={WORDS}>
        {HOW_INVITES_WORK}
      </Text>
      <Back signIn={signIn} />
    </TitledBox>
  )
}

/**
 * What the link is for, in the words its unfurl uses (`inviteCard`): the
 * Game and who mediates it, from the one preview a stranger may read.
 */
function InviteWords({ preview }: { preview: InvitePreviewAnswer }) {
  return (
    <Text style={WORDS}>
      {playGamesCopy('youreInvitedTo')}
      <strong>{preview.gameName}</strong>
      {preview.mediatedBy ? playGamesCopy('mediatedBy', { name: preview.mediatedBy }) : ''}.
      {/* What the Game says of itself (ADR-067 §3), in its Mediator's words. */}
      {preview.description ? <span style={DESCRIPTION}>{preview.description}</span> : null}
    </Text>
  )
}

type InviteProps = {
  token: string
  /** Back from "Sign in to join": join without asking again. */
  joinOnArrival?: boolean
}

function ConnectedInvite({ token, joinOnArrival = false }: InviteProps) {
  const preview = useInvitePreview(token)
  const redeem = useGamesCall('invites.redeem')
  const navigate = useNavigate()
  // How the table will call them, asked here once and filled in (r7 C1).
  const name = useTableName()

  const join = useServerAction(() => redeem({ code: token }), {
    failure: playGamesCopy('inviteNotUsed'),
  })
  // The arrival join runs once, whatever the live preview does after it.
  const arrived = useRef(false)

  const accept = async () => {
    await name.keep()
    const result = await join.run()
    if (!result.ok) return
    // Joined (or already in it): open the Game's own page, in Play.
    void navigate({ to: '/campaigns/$gameId', params: { gameId: result.value.gameId } })
  }

  const live = preview != null

  // Back from signing in, the press was the decision: join at once, under the
  // account's name, unless it has none yet, when the field asks first.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `accept` is rebuilt every render; the ref makes this a one-shot keyed on the preview and the name landing
  useEffect(() => {
    if (!joinOnArrival || !live || !name.loaded || arrived.current) return
    arrived.current = true
    if (name.known) void accept()
  }, [joinOnArrival, live, name.loaded])

  if (preview === undefined) return <Text>{playGamesCopy('checkingThatInvite')}</Text>

  if (preview === null) return <DeadLink headline={DEAD_HEADLINE} ask={DEAD_ASK} />

  return (
    <TitledBox title={playGamesCopy('youHaveBeenInvited')}>
      <InviteWords preview={preview} />
      <Text variant="hint" style={WORDS}>
        {playGamesCopy('everyoneAtATableCan')}
      </Text>
      <TableNameField name={name} onEnter={() => void (join.pending || accept())} />
      <div style={ACTIONS}>
        <Button variant="primary" size="full" disabled={join.pending} onClick={() => void accept()}>
          {playGamesCopy('joinThisGame')}
        </Button>
      </div>
      <FieldError>{join.error}</FieldError>
    </TitledBox>
  )
}

/**
 * The signed-out view. It still previews the invite, because the point of a
 * link is that it means something before you have an account — the invite
 * preview is a signed-out read for exactly this.
 */
function SignedOutInvite({ token }: { token: string }) {
  const preview = useInvitePreview(token)

  if (preview === undefined) return <Text>{playGamesCopy('checkingThatInvite')}</Text>
  if (preview === null) return <DeadLink headline={DEAD_HEADLINE} ask={DEAD_ASK} signIn />

  return (
    <TitledBox title={playGamesCopy('youHaveBeenInvited')}>
      <InviteWords preview={preview} />
      <Text variant="hint" style={WORDS}>
        {playGamesCopy('signInToJoinYour')}
      </Text>
      <div>
        {/* Back here with `?join=1`, so the round trip ends in the Game. */}
        <SignInControl
          label={playGamesCopy('signInToJoin')}
          size="full"
          redirectTo={`${invitePath(token)}?join=1`}
        />
      </div>
    </TitledBox>
  )
}

export function InviteScreen({ token, joinOnArrival = false }: InviteProps) {
  const { status } = useSync()

  const body = () => {
    if (status === 'live') return <ConnectedInvite token={token} joinOnArrival={joinOnArrival} />
    if (status === 'offline') {
      return (
        // What being offline means here (chrome K5): an unlabelled note.
        <Callout role="note">
          <Text>{playGamesCopy('youAreOfflineSoThis')}</Text>
        </Callout>
      )
    }
    return <SignedOutInvite token={token} />
  }

  return (
    <PageShell
      measure={PAGE_MEASURE}
      band={
        <ChapterBand tone="play" measure={PAGE_MEASURE}>
          {playGamesCopy('joinAGame')}
        </ChapterBand>
      }
    >
      <div style={COLUMN}>{body()}</div>
    </PageShell>
  )
}
