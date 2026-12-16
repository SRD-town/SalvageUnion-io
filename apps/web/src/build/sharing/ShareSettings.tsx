/**
 * ShareSettings — who can see one player thing, set where it stands: the
 * "Who can see it" answers (`WhoCanSee`, the kit's `st-share`), and, while it
 * is Public, the link, a copy button and a QR of it inside that answer's frame.
 *
 * One control for the five kinds a player can share (`lib/sharing/visibility.ts`).
 * Each answer writes as it is picked, server first:
 *
 *  - **A sheet** (pilot, mech, crawler, built NPC) switches `publicRead` with
 *    `publicSheet.setPublic` (ADR-032): "Public" sets it, the
 *    answer its container gives clears it. Whether it is public is read back
 *    from its room's own unit (`useSheetIsPublic`).
 *  - **A pattern** takes all three through `shelf.setPatternVisibility`, read
 *    back from `shelf.patternSharing`. Shared by link, it may also be shared
 *    with everyone on the Reference as Homebrew (`homebrew.setShared`, ADR-061).
 *
 * Either way the link is `/p/:kind/<name>-<short id>` (`shareSegment`): one
 * derived URL, so going back to a narrower answer revokes it everywhere at once.
 *
 * Connected-only, and the gate lives in the PARENT (`ShareStatusDialog`): these
 * components call `useQuery`/`useMutation`, which cannot be called
 * conditionally (Rules of Hooks), so returning null from inside would still run
 * them.
 */

import { publicPath } from 'game-domain/entityKinds'
import type { CSSProperties } from 'react'
import { useState } from 'react'
import { FieldError, Switch } from '../../components/app'
import { Field, Select, Stack, tokens } from '../../components/index'
import { useMe } from '../../lib/account/accountApi'
import { useServerAction } from '../../lib/connection/useServerAction'
import { useSoftLinkList } from '../../lib/entities'
import { crewLinkOf } from '../../lib/npcs/npcModel'
import { usePatternSharing, useSharingAct, useSheetIsPublic } from '../../lib/sharing/reads'
import type { ShareKind, Visibility } from '../../lib/sharing/visibility'
import {
  mediatorOnly,
  patternChoices,
  sheetChoices,
  sheetVisibility,
} from '../../lib/sharing/visibility'
import { appUrl } from '../../lib/site'
import { buildSharingCopy } from '../../messages/build-sharing'
import { useGamesQuery } from '../../replica/roomCalls'
import { LinkQr } from './LinkQr'
import { WhoCanSee } from './WhoCanSee'

type ShareSettingsProps = {
  kind: ShareKind
  /** The app-level id: what the public route is addressed by. */
  appId: string
  /** Its name, the readable half of its short link (`shareSegment`). */
  name?: string
  /** A sheet's container: the Game it is in, or null on the shelf. Unused for a pattern. */
  gameId?: string | null
  /** Injectable clipboard writer for testing. */
  clipboardWriter?: (text: string) => Promise<void>
}

/** The answers' own hint (`Radio`'s description): every line under Public reads as one. */
const MUTED_CAPTION = {
  color: tokens.color.wkMuted, // design-tokens-ignore(muted-note): Radio's description size, every line under Public
  fontFamily: tokens.font.body,
  fontSize: tokens.fontSize.chip,
  lineHeight: 'calc(1 / 0.75)',
} satisfies CSSProperties

const QR_NOTE = { ...MUTED_CAPTION, margin: 0 } satisfies CSSProperties

/** What a defect says; a refusal says the server's own words. */
const SHARE_FAILURE = { failure: buildSharingCopy('shareNotSaved') }

export function ShareSettings(props: ShareSettingsProps) {
  return props.kind === 'pattern' ? (
    <PatternShareSettings {...props} />
  ) : (
    <SheetShareSettings {...props} kind={props.kind} />
  )
}

/** A pilot, mech, crawler or NPC: the container answers for the crew; the link is the switch. */
function SheetShareSettings({
  kind,
  appId,
  name,
  gameId = null,
  clipboardWriter,
}: ShareSettingsProps & { kind: Exclude<ShareKind, 'pattern'> }) {
  const setPublic = useSharingAct<{ kind: string; appId: string; isPublic: boolean }>(
    'publicSheet.setPublic',
    gameId
  )
  const published = useSheetIsPublic(appId, gameId)
  const games = useGamesQuery('games.listMine', gameId === null ? 'skip' : {})
  const share = useServerAction(
    (next: Visibility) => setPublic({ kind, appId, isPublic: next === 'link' }),
    SHARE_FAILURE
  )
  const { pending: busy, error } = share
  // The answer the reader just pressed: the radio shows it while its write is
  // in flight, so a press is never a radio that does not move. The link below
  // still waits for the server's answer.
  const [asked, setAsked] = useState<Visibility | null>(null)

  const inGame = typeof gameId === 'string'
  const gameName = games?.find((g) => g._id === gameId)?.name ?? null
  // `undefined` is still loading; `null` is a real "not published".
  // An NPC in a Game is its Mediator's alone, unless it crews the crawler (MD4-02).
  const softLinks = useSoftLinkList()
  const withheld = mediatorOnly(kind, inGame, crewLinkOf(softLinks, appId) !== undefined)
  const value =
    published === undefined
      ? null
      : sheetVisibility({ isPublic: published, inGame, mediatorOnly: withheld })

  return (
    <Stack gap={12}>
      <WhoCanSee
        name={`share-${kind}-${appId}`}
        choices={sheetChoices({ inGame, gameName, mediatorOnly: withheld })}
        value={busy && asked !== null ? asked : value}
        onChange={(next) => {
          setAsked(next)
          void share.run(next)
        }}
        disabled={busy}
        url={appUrl(publicPath(kind, appId, name))}
        qr={<LinkQr url={appUrl(publicPath(kind, appId, name))} />}
        aside={<p style={QR_NOTE}>{buildSharingCopy('scanToOpenOnAnother')}</p>}
        clipboardWriter={clipboardWriter}
      />
      {error !== null && <FieldError spaceAbove={8}>{error}</FieldError>}
    </Stack>
  )
}

/** A pattern: all three answers are its own, the crew one with a Game to name. */
function PatternShareSettings({ appId, name, clipboardWriter }: ShareSettingsProps) {
  const setVisibility = useSharingAct<{
    patternId: string
    visibility: Visibility
    gameId?: string
  }>('shelf.setPatternVisibility', null)
  const sharing = usePatternSharing()
  const games = useGamesQuery('games.listMine', {})
  // The name Public credits, said before it is chosen (r8 E12).
  const me = useMe()
  const maker = me === undefined ? undefined : (me?.displayName ?? null)
  const [pickedGame, setPickedGame] = useState<string | null>(null)
  const share = useServerAction(
    (next: Visibility, nextGame: string | null) =>
      setVisibility({
        patternId: appId,
        visibility: next,
        ...(next === 'game' && nextGame ? { gameId: nextGame } : {}),
      }),
    SHARE_FAILURE
  )
  const { pending: busy, error } = share

  const mine = sharing?.find((s) => s.appId === appId)
  const value = sharing === undefined ? null : (mine?.visibility ?? 'private')
  const gameChoices = games ?? []
  // The Game it is shared with first, then the one picked, then the first.
  const gameId = pickedGame ?? mine?.gameId ?? gameChoices[0]?._id ?? null
  const gameName = gameChoices.find((g) => g._id === gameId)?.name ?? null

  const choose = (next: Visibility, nextGame: string | null = gameId) =>
    void share.run(next, nextGame)

  return (
    <Stack gap={12}>
      <WhoCanSee
        name={`share-pattern-${appId}`}
        choices={patternChoices({ gameName: gameChoices.length > 0 ? gameName : null, maker })}
        value={value}
        onChange={(next) => choose(next)}
        disabled={busy}
        url={appUrl(publicPath('pattern', appId, name))}
        qr={<LinkQr url={appUrl(publicPath('pattern', appId, name))} />}
        aside={
          <Stack gap={8}>
            <ShareOnReference appId={appId} shared={mine?.homebrew === true} locked={busy} />
            <p style={QR_NOTE}>{buildSharingCopy('scanToOpenOnAnother')}</p>
          </Stack>
        }
        clipboardWriter={clipboardWriter}
      >
        {value === 'game' && gameChoices.length > 1 && (
          <Field label={buildSharingCopy('whichGame')} htmlFor={`share-game-${appId}`}>
            <Select
              // Slotted into st-share, so its fieldset does not lock it.
              disabled={busy || value === null}
              id={`share-game-${appId}`}
              value={gameId ?? ''}
              onChange={(e) => {
                setPickedGame(e.target.value)
                choose('game', e.target.value)
              }}
            >
              {gameChoices.map((g) => (
                <option key={g._id} value={g._id}>
                  {g.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
      </WhoCanSee>
      {error !== null && <FieldError spaceAbove={8}>{error}</FieldError>}
    </Stack>
  )
}

/** A link-shared pattern's second opt-in: Homebrew on the Reference (ADR-061). */
function ShareOnReference({
  appId,
  shared,
  locked,
}: {
  appId: string
  shared: boolean
  /** The visibility write is in flight. */
  locked: boolean
}) {
  const setShared = useSharingAct<{ patternId: string; shared: boolean }>(
    'homebrew.setShared',
    null
  )
  const write = useServerAction(
    (next: boolean) => setShared({ patternId: appId, shared: next }),
    SHARE_FAILURE
  )
  return (
    <Stack gap={4}>
      <div>
        <Switch
          checked={shared}
          disabled={write.pending || locked}
          onChange={(next) => void write.run(next)}
        >
          {buildSharingCopy('shareOnReference')}
        </Switch>
      </div>
      <p style={QR_NOTE}>{buildSharingCopy('shareOnReferenceHint')}</p>
      {write.error !== null && <FieldError spaceAbove={8}>{write.error}</FieldError>}
    </Stack>
  )
}
