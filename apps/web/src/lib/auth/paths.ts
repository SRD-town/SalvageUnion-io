/** The sign-in's addresses on the site, served by the Worker (`src/worker/auth/`). */
export const AUTH_PATHS = {
  /** `GET ?to=<site path>`: off to Discord, back to `to`. */
  signIn: '/auth/sign-in',
  /** `GET`: Discord's redirect back. */
  callback: '/auth/callback',
  /** `GET`: who is signed in (`SessionAnswer`), or a 401. */
  session: '/auth/session',
  /** `POST`: ends the session. */
  signOut: '/auth/sign-out',
  /** `POST {email, password, flow}`: the test seam, only where `TEST_AUTH` is set. */
  testSignIn: '/auth/test-sign-in',
  /** `POST`: deletes everything the account holds, then its sign-in and every session. */
  deleteAccount: '/auth/delete-account',
  /** `GET`: everything the account holds, as one JSON download (`AccountExport` under `data`). */
  exportAccount: '/auth/export-account',
  /**
   * The Discord Activity's sign-in (`src/activity/`): `GET` answers the
   * application's client id; `POST {code}` trades the code the Embedded App
   * SDK's `authorize` gave for a session and the access token its
   * `authenticate` takes (`{ accessToken }`, read by the kit's `signInActivity`).
   */
  activity: '/auth/activity',
  /**
   * Sign in with Kith (`kithtown/worker/auth` `handOff`): `GET ?from=kith&to=<site path>`
   * (with `sign-in=1` for the button) asks Kith who is signed in there and
   * lands on `to` signed in; Kith redeems nothing here, this site only takes.
   */
  handOff: '/auth/hand-off',
  /**
   * This site's own sign-in page's email routes (`/sign-in/`), relayed to
   * Kith.town's accounts over the `KITH` binding (`kithtown/worker/auth`
   * `handOff.relay`): `sign-in/`, `sign-up/`, `forgot/` and `reset/` under it.
   */
  relay: '/auth/relay/',
} as const

/** This site's own sign-in pages, in its look (`reference/pages/sign-in.page.tsx`). */
export const SIGN_IN_PAGES = {
  signIn: '/sign-in/',
  signUp: '/sign-up/',
  reset: '/reset-password/',
} as const

/** Kith, where this site's accounts sign in (`handOff`), and its hand-off address. */
export const KITH = { name: 'kith', handOff: 'https://kith.town/auth/hand-off/' } as const

/** The one host Kith hands visitors back to: a Preview or local build signs in with Discord. */
export const SITE_HOST = 'salvageunion.io'

export const AUTH_PREFIX = '/auth/'

/** What `session` answers when signed in. */
export type SessionAnswer = {
  /** The account's id (`accounts.account_id`). */
  account: string
  /** Who the rooms and the shared database name this player as: their Discord id (`identityOf`). */
  person: string
  /**
   * Discord's display name and avatar as the sign-in saved them, `null` for a
   * test account. The app shows the AccountRoom profile instead.
   */
  name?: string | null
  avatarUrl?: string | null
}
