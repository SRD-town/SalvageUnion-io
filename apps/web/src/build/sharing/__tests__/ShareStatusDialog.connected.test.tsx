import 'kithtown/ui/share'
import 'kithtown/ui/switch'
import { afterAll, beforeEach, describe, expect, test } from 'bun:test'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'

/**
 * ShareStatusDialog when Connected: one "Who can see it" control (the kit's
 * st-share, read through its shadow root) for every
 * kind a player shares — Only me, My Game's crew, Public — and,
 * while it is shared by link, the `/p/:kind/:appId` link, a copy button and a
 * QR of it (ADR-032, ADR-036). No snapshot control survives anywhere in it.
 *
 * What is shared is the rooms': a sheet's `publicRead` in its room, a
 * pattern's `sharing` record in the account room; every write is an act on a
 * stand-in room (`test/roomsStub.ts`). Only the Games list is a mocked read.
 */

import { acceptingRooms, roomActs } from '../../../../test/roomsStub'
import { installServerMocks, setQueryAnswers } from '../../../components/__tests__/serverMock'
import { APP_BASE } from '../../../lib/appBase'
import type { ShareKind } from '../../../lib/sharing/visibility'
import { pageOrigin } from '../../../lib/site'
import { gameScope } from '../../../replica/replica'
import { holdSharedByLink } from '../../../replica/sharedByLink'
import type { SyncState } from '../../../replica/syncContext'
import { forgetTableState, serveTableState } from '../../../replica/tableState'

// Module scope, before the imports below: `mock.module` only affects imports
// that resolve after it runs. See `serverMock.ts` for the capture/restore rules.
// `authReact` because the dialog can mount `SignInControl`.
const serverMocks = await installServerMocks()

/** The acts' args, in order. */
const mutations = () => roomActs.map((a) => a.args)

/** A sheet's room says whether it is shared by link; on the shelf, the account room. */
function sheetShared(appId: string, publicRead: boolean, gameId: string | null = null) {
  holdSharedByLink(gameId === null ? 'account' : gameScope(gameId), [{ appId, publicRead }])
}

/** The account room's `sharing` records. */
function patternSharing(...records: { appId: string; [k: string]: unknown }[]) {
  serveTableState('account', {
    sharing: records.map(({ appId, ...body }) => ({ appId, body })),
  })
}

const { ShareStatusDialog } = await import('../ShareStatusDialog')
const { SyncContext } = await import('../../../replica/syncContext')

const CONNECTED: SyncState = {
  status: 'live',
  canWrite: true,
  outdated: false,
}

const GAMES = [{ _id: 'game-1', name: 'The Long Haul', mediator: false }]

function renderDialog({
  kind = 'pilot',
  id = 'pilot-1',
  gameId = null,
  clipboardWriter,
}: {
  kind?: ShareKind
  id?: string
  gameId?: string | null
  clipboardWriter?: (text: string) => Promise<void>
} = {}) {
  return render(
    <SyncContext.Provider value={CONNECTED}>
      <ShareStatusDialog
        kind={kind}
        id={id}
        name="Mara Vex"
        gameId={gameId}
        open
        onOpenChange={() => {}}
        clipboardWriter={clipboardWriter}
      />
    </SyncContext.Provider>
  )
}

/**
 * The kit's st-share keeps its fieldset, radios, link and Copy in its shadow
 * root, which a role query does not enter: read them there.
 */
function shadow(): ShadowRoot {
  const root = document.querySelector('st-share')?.shadowRoot
  if (!root) throw new Error('no st-share rendered')
  return root
}

/** Each answer by its words, as the radio's value. */
const ANSWERS: [RegExp, string][] = [
  [/only me/i, 'private'],
  [/my game’s crew/i, 'game'],
  [/^public/i, 'link'],
]

function radio(name: RegExp): HTMLInputElement {
  const value = ANSWERS.find(([words]) => words.source === name.source)?.[1]
  const input = shadow().querySelector<HTMLInputElement>(`input[type="radio"][value="${value}"]`)
  if (!input) throw new Error(`no ${name} radio`)
  // Its words are the label it sits in: the answer asked for is the one shown.
  expect(input.closest('label')?.querySelector('[part="label"]')?.textContent ?? '').toMatch(name)
  return input
}

/** The link's address while there is one. */
const linkShown = () => shadow().querySelector<HTMLInputElement>('[part="url"]')?.value ?? null

/** The Copy button while there is a link. */
const copyButton = () => shadow().querySelector<HTMLButtonElement>('[part="copy"]')

/** The shadow root's words: legend, answers and their hints, and any error. */
const shareText = () => shadow().textContent ?? ''

beforeEach(() => {
  forgetTableState()
  acceptingRooms()
  setQueryAnswers({})
})

describe('ShareStatusDialog — a sheet on the shelf, not shared', () => {
  test('asks who can see it, answered Only me, and nothing about snapshots', async () => {
    sheetShared('pilot-1', false)
    await act(async () => {
      renderDialog()
    })

    expect(shadow().querySelector('legend')?.textContent).toMatch(/who can see it/i)
    expect(radio(/only me/i).checked).toBe(true)
    expect(radio(/^public/i).checked).toBe(false)
    // On the shelf there is no crew to share with: shown, disabled, explained.
    expect(radio(/my game’s crew/i).disabled).toBe(true)
    expect(shareText()).toMatch(/move it into a game/i)
    expect(screen.queryByRole('button', { name: /snapshot/i })).toBeNull()
    // Nothing is public, so there is no link to show or encode.
    expect(copyButton()).toBeNull()
    expect(screen.queryByTestId('share-qr')).toBeNull()
  })

  test('Public sets publicRead on exactly this entity', async () => {
    sheetShared('pilot-1', false)
    await act(async () => {
      renderDialog()
    })

    await act(async () => {
      fireEvent.click(radio(/^public/i))
    })

    expect(mutations()).toEqual([{ kind: 'pilot', appId: 'pilot-1', isPublic: true }])
  })
})

describe('ShareStatusDialog — a Public pilot shares their crew in the same dialog (r5 C15)', () => {
  test('Also share makes the mech and crawler not yet shared Public, one write each', async () => {
    const { crawlerFixture, mechFixture, softLinkFixture } = await import(
      '../../../components/__tests__/fixtures'
    )
    const { useUnits } = await import('../../../replica/units')
    useUnits.setState({
      mechs: [mechFixture({ id: 'm1', name: 'Old Dobbin' })],
      crawlers: [crawlerFixture({ id: 'c1', name: 'Tenacity' })],
      softLinks: [
        softLinkFixture('mech-to-pilot', 'm1', 'pilot-1'),
        softLinkFixture('pilot-to-crawler', 'pilot-1', 'c1'),
      ],
    })
    holdSharedByLink('account', [
      { appId: 'pilot-1', publicRead: false },
      { appId: 'm1', publicRead: false },
      { appId: 'c1', publicRead: false },
    ])
    await act(async () => {
      renderDialog()
    })
    // Not offered until the pilot itself is Public.
    expect(screen.queryByRole('button', { name: /^Also share/ })).toBeNull()
    await act(async () => {
      holdSharedByLink('account', [
        { appId: 'pilot-1', publicRead: true },
        { appId: 'm1', publicRead: false },
        { appId: 'c1', publicRead: false },
      ])
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Also share Old Dobbin and Tenacity' }))
    })
    expect(mutations()).toEqual([
      { kind: 'mech', appId: 'm1', isPublic: true },
      { kind: 'crawler', appId: 'c1', isPublic: true },
    ])
    act(() => useUnits.setState({ mechs: [], crawlers: [], softLinks: [] }))
  })
})

describe('ShareStatusDialog — a sheet shared by link', () => {
  test('the link is the name and a short id, not the whole app id', async () => {
    sheetShared('0a1b2c3d-4e5f-4789-abcd-ef0123456789', true)
    await act(async () => {
      renderDialog({ id: '0a1b2c3d-4e5f-4789-abcd-ef0123456789' })
    })

    expect(linkShown()).toBe(`${pageOrigin()}${APP_BASE}/p/pilot/mara-vex-0a1b2c3d4e5f`)
  })

  test('shows the /p/ link, copies it, and renders a QR of it', async () => {
    sheetShared('pilot-1', true)
    const writes: string[] = []
    await act(async () => {
      renderDialog({
        clipboardWriter: async (text) => {
          writes.push(text)
        },
      })
    })

    const url = `${pageOrigin()}${APP_BASE}/p/pilot/pilot-1`
    expect(radio(/^public/i).checked).toBe(true)
    expect(linkShown()).toBe(url)

    const copy = copyButton()
    expect(copy?.getAttribute('aria-label')).toBe('Copy public link')
    await act(async () => {
      copy?.click()
    })
    await (document.querySelector('st-share') as HTMLElement & { updateComplete: Promise<boolean> })
      .updateComplete
    expect(writes).toEqual([url])
    // The button says so where a sighted reader looks, not only to a screen reader (r3 L6).
    expect(copy?.textContent?.trim()).toBe('Copied')

    const qr = await screen.findByTestId('share-qr')
    expect(qr.getAttribute('aria-label')).toBe('QR code linking to this sheet')
    await waitFor(() => {
      expect(qr.querySelector('svg')).not.toBeNull()
    })
  })

  test('Only me turns it off', async () => {
    sheetShared('pilot-1', true)
    await act(async () => {
      renderDialog()
    })

    await act(async () => {
      fireEvent.click(radio(/only me/i))
    })

    expect(mutations()).toEqual([{ kind: 'pilot', appId: 'pilot-1', isPublic: false }])
  })
})

describe('ShareStatusDialog — a sheet in a Game', () => {
  test('its crew can see it, so the answer is My Game’s crew and Only me is out of reach', async () => {
    sheetShared('mech-1', false, 'game-1')
    setQueryAnswers({ 'games.listMine': GAMES })
    await act(async () => {
      renderDialog({ kind: 'mech', id: 'mech-1', gameId: 'game-1' })
    })

    expect(radio(/my game’s crew/i).checked).toBe(true)
    expect(radio(/only me/i).disabled).toBe(true)
    expect(shareText()).toMatch(/everyone in the long haul can see it/i)
  })

  test('going back from the link to the crew clears publicRead', async () => {
    sheetShared('mech-1', true, 'game-1')
    setQueryAnswers({ 'games.listMine': GAMES })
    await act(async () => {
      renderDialog({ kind: 'mech', id: 'mech-1', gameId: 'game-1' })
    })

    await act(async () => {
      fireEvent.click(radio(/my game’s crew/i))
    })

    expect(mutations()).toEqual([{ kind: 'mech', appId: 'mech-1', isPublic: false }])
  })
})

describe('ShareStatusDialog — a built NPC', () => {
  test('shares by link exactly as a sheet does, at /p/npc/', async () => {
    sheetShared('npc-1', true)
    await act(async () => {
      renderDialog({ kind: 'npc', id: 'npc-1' })
    })

    expect(radio(/^public/i).checked).toBe(true)
    expect(linkShown()).toBe(`${pageOrigin()}${APP_BASE}/p/npc/npc-1`)

    await act(async () => {
      fireEvent.click(radio(/only me/i))
    })
    expect(mutations()).toEqual([{ kind: 'npc', appId: 'npc-1', isPublic: false }])
  })
})

describe('ShareStatusDialog — a mech pattern', () => {
  test('takes all three answers through the pattern’s own write', async () => {
    patternSharing({
      appId: 'pattern-1',
      visibility: 'private',
      gameId: null,
      gameName: null,
      builtCount: 0,
    })
    setQueryAnswers({ 'games.listMine': GAMES })
    await act(async () => {
      renderDialog({ kind: 'pattern', id: 'pattern-1' })
    })

    expect(radio(/only me/i).checked).toBe(true)
    expect(radio(/my game’s crew/i).disabled).toBe(false)

    await act(async () => {
      fireEvent.click(radio(/my game’s crew/i))
    })
    await act(async () => {
      fireEvent.click(radio(/^public/i))
    })

    expect(mutations()).toEqual([
      { patternId: 'pattern-1', visibility: 'game', gameId: 'game-1' },
      { patternId: 'pattern-1', visibility: 'link' },
    ])
  })

  test('shared with a crew, a player in two Games picks which', async () => {
    patternSharing({
      appId: 'pattern-1',
      visibility: 'game',
      gameId: 'game-1',
      gameName: 'The Long Haul',
      builtCount: 0,
    })
    setQueryAnswers({
      'games.listMine': [...GAMES, { _id: 'game-2', name: 'Dust Runners', mediator: false }],
    })
    await act(async () => {
      renderDialog({ kind: 'pattern', id: 'pattern-1' })
    })

    const which = screen.getByLabelText(/which game/i) as HTMLSelectElement
    expect(which.value).toBe('game-1')
    await act(async () => {
      fireEvent.change(which, { target: { value: 'game-2' } })
    })
    expect(mutations()).toEqual([{ patternId: 'pattern-1', visibility: 'game', gameId: 'game-2' }])
  })

  test('a link that will not copy says so', async () => {
    sheetShared('pilot-1', true)
    await act(async () => {
      renderDialog({
        clipboardWriter: async () => {
          throw new Error('denied')
        },
      })
    })
    await act(async () => {
      copyButton()?.click()
    })
    await (document.querySelector('st-share') as HTMLElement & { updateComplete: Promise<boolean> })
      .updateComplete
    expect(shareText()).toMatch(/could not copy/i)
  })

  test('shared by link: the /p/pattern/ link', async () => {
    patternSharing({
      appId: 'pattern-1',
      visibility: 'link',
      gameId: null,
      gameName: null,
      builtCount: 2,
    })
    setQueryAnswers({ 'games.listMine': [] })
    await act(async () => {
      renderDialog({ kind: 'pattern', id: 'pattern-1' })
    })

    expect(radio(/^public/i).checked).toBe(true)
    // No Game to share with: the crew answer is shown, disabled, explained.
    expect(radio(/my game’s crew/i).disabled).toBe(true)
    expect(linkShown()).toBe(`${pageOrigin()}${APP_BASE}/p/pattern/pattern-1`)
  })

  test('shared by link, it may also be shared on the Reference; otherwise that is not offered', async () => {
    const share = (homebrew: boolean, visibility = 'link') => {
      patternSharing({
        appId: 'pattern-1',
        visibility,
        gameId: null,
        gameName: null,
        builtCount: 0,
        homebrew,
      })
      setQueryAnswers({ 'games.listMine': [] })
    }
    // The kit's st-switch keeps its role="switch" button in its shadow root,
    // which a role query does not enter: find the host by its words.
    const onReference = () =>
      [
        ...document.querySelectorAll<
          HTMLElement & { checked: boolean; updateComplete: Promise<boolean> }
        >('st-switch'),
      ].find((host) => host.textContent?.trim() === 'Share on the Reference') ?? null
    const press = async (host: ReturnType<typeof onReference>) => {
      await host?.updateComplete
      const button = host?.shadowRoot?.querySelector('button')
      if (!button) throw new Error('the switch rendered no button')
      await act(async () => {
        fireEvent.click(button)
      })
    }

    share(false, 'private')
    const { unmount } = renderDialog({ kind: 'pattern', id: 'pattern-1' })
    expect(onReference()).toBeNull()
    unmount()

    share(false)
    const second = renderDialog({ kind: 'pattern', id: 'pattern-1' })
    expect(onReference()?.checked).toBe(false)
    await press(onReference())
    second.unmount()

    share(true)
    renderDialog({ kind: 'pattern', id: 'pattern-1' })
    expect(onReference()?.checked).toBe(true)
    await press(onReference())
    expect(mutations()).toEqual([
      { patternId: 'pattern-1', shared: true },
      { patternId: 'pattern-1', shared: false },
    ])
  })
})

afterAll(serverMocks.restore)
