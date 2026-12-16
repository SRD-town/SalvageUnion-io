import { kithAccountSettings } from 'kithtown/core/privacy'
import type { CSSProperties, ReactNode } from 'react'
import { useRef, useState } from 'react'
import { Cluster, ConfirmDialog, FieldError, PageShell } from '../../components/app'
import {
  Button,
  ChapterBand,
  EmptyState,
  Input,
  Pending,
  SlabSection,
  Stack,
  Text,
  tokens,
} from '../../components/index'
import { useMe, useUpdateProfile } from '../../lib/account/accountApi'
import { deleteAccount, exportAccount } from '../../lib/auth/session'
import { useServerAction } from '../../lib/connection/useServerAction'
import { PAGE_MEASURE } from '../../lib/pageMeasure'
import { buildAccountCopy } from '../../messages/build-account'
import { useSync } from '../../replica/syncContext'
import { SignInControl } from './SignInControl'
import { useSignOut } from './useSignOut'

/** What Kith.town owns for this account: sign-ins, email and notifications, set there once. */
const KITH = kithAccountSettings('SalvageUnion.io')

/**
 * The settings screen (ADR-030 §6), at `/settings`: profile, export, delete.
 *
 * `/account` redirects here (`routes/account.tsx`), so old links and the
 * Discord bot's still land. Your Games are their own tab, `/campaigns/`, each
 * opening a Game's page (ADR-066).
 *
 * It wears the Training Bay's clothes (`build/shelves/Shelves.tsx`): the ink
 * band on the workshop ground, the 75rem column, and each concern a section
 * under a solid Slab stamp, one full-width row each: what it does, then the
 * button that does it, under the words, so you read before you press.
 *
 * What remains lives on one page deliberately. Holding somebody's Discord
 * identity creates obligations — let me see it, let me correct it, let me take
 * it away, let me erase it — and splitting those across surfaces is how one of
 * them quietly never ships.
 */

/** A concern's controls and notes, 12px apart under its stamp. */
const BODY = {
  display: 'flex',
  flexDirection: 'column',
  gap: tokens.space[12],
} satisfies CSSProperties

const NOTE = { margin: 0 } satisfies CSSProperties

const GROW = { flex: '1 1 12rem', maxWidth: '24rem', minWidth: 0 } satisfies CSSProperties

/** The Training Bay's action type: uppercase display face at page-action height. */
const ACTION = 'su-shelves-action'

/** Save `file` as `filename`, from the page: the export is fetched first, so a refusal is said, never saved. */
function saveFile(filename: string, file: Blob): void {
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  // Later, not at once: some browsers drop a download whose address is already gone.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

type SectionProps = { id: string; title: string; children: ReactNode }

/** One concern: its stamp, which also names the region, then its notes and controls. */
function Section({ id, title, children }: SectionProps) {
  return (
    <SlabSection as="h2" id={id} title={title} bodyStyle={BODY}>
      {children}
    </SlabSection>
  )
}

function SignedInAccount() {
  const me = useMe()
  const save = useServerAction(useUpdateProfile(), {
    failure: buildAccountCopy('displayNameNotSaved'),
  })
  const exported = useServerAction(exportAccount, {
    failure: buildAccountCopy('dataNotGathered'),
  })
  const erase = useServerAction(deleteAccount, {
    failure: buildAccountCopy('accountNotDeleted'),
  })

  const [name, setName] = useState<string | null>(null)
  // The answer to Save: said once it is kept, taken back when the name is typed in again.
  const [saved, setSaved] = useState(false)
  const [confirming, setConfirming] = useState(false)
  // The words a failed deletion was given (`useServerAction`), for the dialog,
  // which holds the failure on itself (ruleset §3.1: destruction behind
  // `ConfirmDialog`).
  const eraseFailure = useRef('')
  const signOut = useSignOut()

  if (me === undefined) return <Pending label={buildAccountCopy('yourAccount')} />
  if (me === null)
    return <EmptyState variant="quiet" body={buildAccountCopy('noAccountIsHeldFor')} />

  const value = name ?? me.displayName ?? ''
  const saveName = () => {
    setSaved(false)
    void save.run({ displayName: value }).then((answer) => setSaved(answer.ok))
  }

  return (
    <Stack gap={32}>
      <Section id="settings-name" title={buildAccountCopy('displayName')}>
        <Text variant="hint" style={NOTE}>
          {buildAccountCopy('displayNameHint')}
        </Text>
        {/* No `Field` wrapper: the stamp already reads "Display name". */}
        <Cluster gap={8}>
          <Input
            aria-label={buildAccountCopy('displayName')}
            placeholder={buildAccountCopy('yourDiscordName')}
            style={GROW}
            value={value}
            onChange={(e) => {
              setSaved(false)
              setName(e.target.value)
            }}
            // Enter saves, as Save does (r5 C4).
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || save.pending) return
              e.preventDefault()
              saveName()
            }}
          />
          <Button
            variant="primary"
            size="full"
            className={ACTION}
            disabled={save.pending}
            onClick={saveName}
          >
            {save.pending ? buildAccountCopy('saving') : buildAccountCopy('save')}
          </Button>
        </Cluster>
        <FieldError>{save.error}</FieldError>
        <Text as="p" variant="hint" role="status" style={NOTE}>
          {saved ? buildAccountCopy('saved') : ''}
        </Text>
      </Section>

      <Section id="settings-kith" title={KITH.heading}>
        <Text variant="hint" style={NOTE}>
          {KITH.body}
        </Text>
        <Cluster gap={8}>
          <Button className={ACTION} href={KITH.href}>
            {KITH.label}
          </Button>
        </Cluster>
      </Section>

      <Section id="settings-data" title={buildAccountCopy('yourData')}>
        <Text variant="hint" style={NOTE}>
          {buildAccountCopy('everythingYouOwnCrewmatesCharacters')}
        </Text>
        <Cluster gap={8}>
          {/* Sign-in's export (`GET /auth/export-account`), fetched then saved. */}
          <Button
            className={ACTION}
            disabled={exported.pending}
            onClick={() =>
              void exported.run().then((answer) => {
                if (answer.ok) saveFile('salvageunion-account-export.json', answer.value)
              })
            }
          >
            {buildAccountCopy('downloadMyData')}
          </Button>
        </Cluster>
        <FieldError>{exported.error}</FieldError>
      </Section>

      <Section id="settings-delete" title={buildAccountCopy('deleteAccount')}>
        <Text variant="hint" style={NOTE}>
          {buildAccountCopy('deletesYourPilotsAndMechs')}
        </Text>
        <Cluster gap={8}>
          <Button variant="primary" className={ACTION} onClick={() => setConfirming(true)}>
            {buildAccountCopy('deleteMyAccount')}
          </Button>
        </Cluster>
        <ConfirmDialog
          open={confirming}
          onOpenChange={(open) => {
            if (!open) erase.clearError()
            setConfirming(open)
          }}
          title={buildAccountCopy('deleteYourAccount')}
          tone="danger"
          body={buildAccountCopy('everythingYouOwnIsDeleted')}
          confirmLabel={buildAccountCopy('permanentlyDelete')}
          pendingLabel={buildAccountCopy('deleting')}
          onConfirm={async () => {
            const result = await erase.run()
            if (!result.ok) {
              eraseFailure.current = result.error
              throw new Error('The account was not deleted')
            }
            // The Worker ended every session with the account; this clears the
            // device's hint as any sign-out does.
            await signOut()
          }}
          describeError={() => eraseFailure.current}
        />
      </Section>
    </Stack>
  )
}

function SettingsBody() {
  const { status } = useSync()

  if (status === 'live') return <SignedInAccount />

  if (status === 'offline') {
    return <EmptyState variant="quiet" body={buildAccountCopy('yourAccountIsUnreachableRight')} />
  }

  return (
    <EmptyState
      variant="quiet"
      body={buildAccountCopy('youAreNotSignedIn')}
      action={<SignInControl />}
    />
  )
}

export function SettingsScreen() {
  return (
    <PageShell
      measure={PAGE_MEASURE}
      stack={false}
      band={
        <ChapterBand tone="ink" measure={PAGE_MEASURE}>
          {buildAccountCopy('settings')}
        </ChapterBand>
      }
    >
      <SettingsBody />
    </PageShell>
  )
}
