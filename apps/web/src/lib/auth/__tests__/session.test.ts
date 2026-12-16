/**
 * The client half of the Worker's session: the handshake `useSession`
 * settles from `/auth/session`, who it names, and the device's stored
 * session. The module keeps one session per page, so the tests run in order
 * against it, each one starting from where the last left the page.
 */

import { afterAll, beforeAll, describe, expect, spyOn, test } from 'bun:test'
import { act, renderHook, waitFor } from '@testing-library/react'
import { RoomDeclined } from '../../../replica/roomSocket'
import { localStore } from '../../safeLocalStorage'
import { AUTH_PATHS } from '../paths'
import { SESSION_KEY } from '../storedSession'

// A copy of its own: the session is the page's, and another file in the run
// may have started the shared one already.
const FRESH = '../session.ts?fresh'
const {
  deleteAccount,
  exportAccount,
  sessionEndedOnPurpose,
  sessionLapsed,
  signIn,
  signOut,
  testSignIn,
  useMyPerson,
  useSession,
} = (await import(FRESH)) as typeof import('../session')

type Answer = Response | Error
let answers: Answer[] = []
/** What every call answers once `answers` runs out, or `null` to refuse it. */
let otherwise: (() => Response) | null = null
const calls: { url: string; init?: RequestInit }[] = []
let fetchSpy: ReturnType<typeof spyOn>

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

beforeAll(() => {
  fetchSpy = spyOn(globalThis, 'fetch').mockImplementation((async (
    input: RequestInfo | URL,
    init?: RequestInit
  ) => {
    calls.push({ url: String(input), init })
    const next = answers.shift() ?? otherwise?.()
    if (next === undefined) throw new Error(`unexpected fetch of ${String(input)}`)
    if (next instanceof Error) throw next
    return next
  }) as typeof fetch)
})

afterAll(() => {
  fetchSpy.mockRestore()
  localStore()?.removeItem(SESSION_KEY)
})

describe('useSession', () => {
  test('stays loading while the Worker is unreachable, and asks again once online', async () => {
    localStore()?.setItem(SESSION_KEY, 'stale')
    answers = [new TypeError('offline')]
    const { result } = renderHook(() => useSession())
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(result.current).toMatchObject({ isLoading: true, isAuthenticated: false })
    expect(localStore()?.getItem(SESSION_KEY)).toBe('stale')

    // Any other copy of the session still loading in this run asks too.
    otherwise = () => new Response(null, { status: 401 })
    try {
      act(() => {
        window.dispatchEvent(new Event('online'))
      })
      await waitFor(() => expect(result.current.isLoading).toBe(false))
    } finally {
      otherwise = null
    }
    expect(result.current.isAuthenticated).toBe(false)
    expect(calls[1]?.url).toBe(AUTH_PATHS.session)
    expect(localStore()?.getItem(SESSION_KEY)).toBeNull()
  })

  test('the test seam signs in, and the session names the player', async () => {
    answers = [new Response(null, { status: 204 }), json({ account: 'user1', person: 'd1' })]
    const { result } = renderHook(() => useSession())
    await act(() => testSignIn('a@example.com', 'password1', 'signUp'))
    const seam = calls.at(-2)
    expect(seam?.url).toBe(AUTH_PATHS.testSignIn)
    expect(JSON.parse(String(seam?.init?.body))).toEqual({
      email: 'a@example.com',
      password: 'password1',
      flow: 'signUp',
    })
    await waitFor(() => expect(result.current.isAuthenticated).toBe(true))
    expect(localStore()?.getItem(SESSION_KEY)).toBe('user1')
    expect(renderHook(() => useMyPerson()).result.current).toBe('d1')
  })
})

describe('sessionLapsed', () => {
  test('a session the Worker still holds has not lapsed; one it no longer does signs the page out', async () => {
    const { result } = renderHook(() => useSession())
    answers = [json({ account: 'user1', person: 'd1' })]
    expect(await sessionLapsed()).toBe(false)
    answers = [new TypeError('offline')]
    expect(await sessionLapsed()).toBe(false)
    expect(result.current.isAuthenticated).toBe(true)

    answers = [new Response(null, { status: 401 })]
    let lapsed = false
    await act(async () => {
      lapsed = await sessionLapsed()
    })
    expect(lapsed).toBe(true)
    expect(sessionEndedOnPurpose()).toBe(false)
    // Signed out already, it has nothing left to lapse.
    answers = [new Response(null, { status: 401 })]
    expect(await sessionLapsed()).toBe(false)

    answers = [json({ account: 'user1', person: 'd1' })]
    await act(async () => {
      await sessionLapsed()
    })
    expect(result.current.isAuthenticated).toBe(true)
  })
})

describe('signOut', () => {
  test('throws when the Worker refuses, and signs out when it answers', async () => {
    const { result } = renderHook(() => useSession())
    answers = [new Response(null, { status: 500 })]
    await expect(signOut()).rejects.toThrow('sign-out answered 500')
    expect(result.current.isAuthenticated).toBe(true)

    answers = [new Response(null, { status: 204 })]
    await act(() => signOut())
    expect(calls.at(-1)).toMatchObject({ url: AUTH_PATHS.signOut, init: { method: 'POST' } })
    expect(result.current).toMatchObject({ isLoading: false, isAuthenticated: false })
    expect(renderHook(() => useMyPerson()).result.current).toBeNull()
    expect(localStore()?.getItem(SESSION_KEY)).toBeNull()
    // Signed out by hand, not lapsed: the waiting edits go with the rows.
    expect(sessionEndedOnPurpose()).toBe(true)
  })
})

describe('deleteAccount', () => {
  test("throws the rooms' refusal in its words, and a failure as an Error", async () => {
    answers = [json({ errorMessage: 'unreachable' }, 409)]
    const refused = await deleteAccount().catch((err: unknown) => err)
    expect(refused).toBeInstanceOf(RoomDeclined)
    expect((refused as RoomDeclined).message).toBe('unreachable')
    answers = [new Response('down', { status: 502 })]
    await expect(deleteAccount()).rejects.toThrow('account deletion answered 502')
  })

  test('signs the page out once the Worker has deleted it', async () => {
    answers = [new Response(null, { status: 204 })]
    await deleteAccount()
    expect(calls.at(-1)).toMatchObject({ url: AUTH_PATHS.deleteAccount, init: { method: 'POST' } })
    expect(localStore()?.getItem(SESSION_KEY)).toBeNull()
  })
})

describe('exportAccount', () => {
  test('answers the file, and throws a refusal in its words rather than saving it', async () => {
    answers = [new Response('{"site":"su"}', { status: 200 })]
    expect(await (await exportAccount()).text()).toBe('{"site":"su"}')
    expect(calls.at(-1)).toMatchObject({ url: AUTH_PATHS.exportAccount })
    answers = [json({ errorMessage: 'Try again soon' }, 409)]
    const refused = await exportAccount().catch((err: unknown) => err)
    expect(refused).toBeInstanceOf(RoomDeclined)
    expect((refused as RoomDeclined).message).toBe('Try again soon')
    answers = [new Response('down', { status: 502 })]
    await expect(exportAccount()).rejects.toThrow('account export answered 502')
    answers = [json({ errorMessage: 'Not signed in' }, 401)]
    const lapsed = await exportAccount().catch((err: unknown) => err)
    expect(lapsed).toBeInstanceOf(RoomDeclined)
    expect((lapsed as RoomDeclined).message).toBe('Sign in again to download your data.')
  })
})

describe('testSignIn', () => {
  test("throws with the Worker's reason", async () => {
    answers = [new Response('no test seam here', { status: 404 })]
    await expect(testSignIn('a@example.com', 'password1', 'signIn')).rejects.toThrow(
      'test sign-in answered 404: no test seam here'
    )
  })
})

describe('signIn', () => {
  test('leaves for the Worker with the app route to come back to', () => {
    const assign = spyOn(window.location, 'assign').mockImplementation(() => undefined)
    try {
      signIn('/invite/abc')
      signIn()
      const [invite, front] = assign.mock.calls.map(([url]) => new URL(String(url), 'https://x'))
      expect(invite?.pathname).toBe(AUTH_PATHS.signIn)
      expect(invite?.searchParams.get('to')).toMatch(/\/invite\/abc$/)
      expect(front?.searchParams.get('to')).toMatch(/\/$/)
    } finally {
      assign.mockRestore()
    }
  })
})

describe('the stored session', () => {
  test('reads as signed out, and writes nothing, where storage is blocked', async () => {
    const { storedSessionAccount, writeStoredSession } = await import('../storedSession')
    const blocked = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      },
      removeItem: () => {
        throw new Error('blocked')
      },
    }
    expect(storedSessionAccount(blocked)).toBeNull()
    expect(storedSessionAccount(null)).toBeNull()
    expect(() => writeStoredSession(blocked, 'user1')).not.toThrow()
  })
})
