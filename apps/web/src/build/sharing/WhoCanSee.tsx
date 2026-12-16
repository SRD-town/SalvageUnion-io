/**
 * WhoCanSee — the one "Who can see it" control, for every kind a player can
 * share: pilot, mech, crawler, built NPC and mech pattern.
 *
 * The kit's `st-share` (kithtown/ui), drawn in SU's look by `.su-share`
 * (styles/partials/share.css): three stacked answers in the same words
 * everywhere — Only me, My Game's crew, Public (`lib/sharing/visibility.ts`).
 * While Public is chosen and there is a `url`, its frame opens onto the link,
 * its copy button, the QR (`qr`) and what goes with it (`aside`). An answer the
 * thing cannot take where it is now stays on screen, disabled, with the
 * reason in its hint: a choice that silently vanished would read as one that
 * does not exist.
 *
 * Controlled: a press asks `onChange` for the answer and the control shows
 * `value` (the caller shows the pressed one while its write is in flight),
 * set before paint on every render.
 * The element (and Lit under it) loads when the control first mounts, never on
 * the app's way in (`app-bundle-budget.e2e.ts`); it upgrades in place.
 *
 * Presentational: it holds no state and writes nothing. `ShareSettings` wires
 * it to the server.
 */

import type { ShareChoice, StShareChangeEvent } from 'kithtown/ui/share'
import type { ReactNode } from 'react'
import { createElement, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { FieldError } from '../../components/app'
import type { Visibility, VisibilityChoice } from '../../lib/sharing/visibility'
import { buildSharingCopy } from '../../messages/build-sharing'
import { atomsCopy } from '../../messages/components-atoms'

type WhoCanSeeProps = {
  /** The radio group's name: unique on the page. */
  name: string
  choices: readonly VisibilityChoice[]
  /** The current answer; null while it is still loading. */
  value: Visibility | null
  onChange: (next: Visibility) => void
  /** Every answer is locked, e.g. while a write is in flight. */
  disabled?: boolean
  /** The public link, opened under Public while it is the answer. */
  url?: string
  /** Left of the link: its QR. */
  qr?: ReactNode
  /** Above the link, right of the QR. */
  aside?: ReactNode
  /** Injectable clipboard writer for testing. */
  clipboardWriter?: (text: string) => Promise<void>
  /** Below the answers: a pattern's Game picker. */
  children?: ReactNode
}

type ShareHost = HTMLElement & {
  choices?: readonly ShareChoice[]
  value?: string
  disabled?: boolean
  url?: string | undefined
  writeText?: ((text: string) => Promise<void>) | undefined
}

/** The words the element says, in SU's catalogue. */
const WORDS = {
  legend: buildSharingCopy('whoCanSeeIt'),
  'url-label': buildSharingCopy('publicLink'),
  'copy-label': buildSharingCopy('copyPublicLink'),
  'copy-text': buildSharingCopy('copy'),
  'copied-text': atomsCopy('copied'),
  'copy-failed': buildSharingCopy('couldNotCopy'),
}

/** A slot's wrapper adds no box of its own. */
const SLOT = { display: 'contents' }

export function WhoCanSee({
  name,
  choices,
  value,
  onChange,
  disabled = false,
  url,
  qr,
  aside,
  clipboardWriter,
  children,
}: WhoCanSeeProps) {
  const host = useRef<ShareHost>(null)
  const asked = useRef(onChange)
  asked.current = onChange

  // A chunk that will not load (a deploy replaced it, or offline) says so,
  // rather than leaving an empty control.
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    import('kithtown/ui/share').catch(() => setFailed(true))
  }, [])

  useEffect(() => {
    const node = host.current
    if (!node) return
    const press = (event: Event) => {
      // Not cancelled: the pressed answer stays while the caller's render
      // runs at once (flushSync), so it never flickers back; that render then
      // sets `value` to whatever the caller shows (below).
      const next = (event as StShareChangeEvent).detail.value
      flushSync(() => asked.current(next))
    }
    node.addEventListener('st-change', press)
    return () => node.removeEventListener('st-change', press)
  }, [])

  // Every render, before paint: the element shows the caller's `value`, also
  // when it moved itself and the caller's answer did not change.
  useLayoutEffect(() => {
    const node = host.current
    if (!node) return
    node.choices = choices.map(({ value: answer, label, description, disabled: off }) => ({
      value: answer,
      label,
      description,
      disabled: off,
    }))
    node.value = value ?? ''
    node.disabled = disabled
    node.url = url
    node.writeText = clipboardWriter
  })

  // Only while the link shows: the QR's encoder loads with its tile, and an
  // unslotted tile would still be fetched.
  const linked = value === 'link' && Boolean(url)
  if (failed) return <FieldError>{buildSharingCopy('shareCouldNotLoad')}</FieldError>
  return createElement(
    'st-share',
    { ref: host, className: 'su-share', name, ...WORDS },
    children,
    !linked || qr == null ? null : (
      <div slot="qr" style={SLOT}>
        {qr}
      </div>
    ),
    !linked || aside == null ? null : (
      <div slot="aside" style={SLOT}>
        {aside}
      </div>
    )
  )
}
