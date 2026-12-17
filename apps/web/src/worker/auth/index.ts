/**
 * Sign-in, on the site Worker: the kit's `createAuth` (`kithtown/worker/auth`),
 * set up for salvageunion.io. Accounts and sessions live in the shared D1
 * database (`apps/web/migrations/0007_sign_in.sql`), the session in an
 * HttpOnly `su_session` cookie.
 *
 *   - `GET /auth/sign-in?to=` → Discord, with PKCE; `to` is a path on this
 *     site, so an invite comes straight back to itself.
 *   - `GET /auth/callback` → the account saved, a session opened, back to `to`;
 *     a round trip that did not finish goes back there signed out, marked
 *     (`SIGN_IN_FAILED`) so the page can say so.
 *   - `GET /auth/session` → who is signed in (`SessionAnswer`), or 401.
 *   - `POST /auth/sign-out` → the session closed.
 *   - `POST /auth/delete-account` → everything the account holds, then its sign-in, gone.
 *   - `GET /auth/export-account` → everything it holds, as one JSON download.
 *   - `GET /auth/activity` → the Discord application's client id, for the
 *     Activity's Embedded App SDK; `POST /auth/activity {code}` → that SDK's
 *     code traded for a session and Discord's access token (`{ accessToken }`).
 *   - `GET /auth/hand-off?from=kith&to=` → Sign in with Kith: Kith is asked who
 *     is signed in there and the visitor lands on `to` signed in, their account
 *     here tied to their Kith account (`migrations/0017_sign_in_with_kith.sql`).
 *     Signed out of Kith, the button (`sign-in=1`) signs in on Kith first.
 *   - `POST /auth/test-sign-in` → the test seam, only where `TEST_AUTH` is
 *     exactly `'true'` (never production's `wrangler.jsonc`); no route elsewhere.
 *
 * An admin is a Discord id `ADMIN_DISCORD_IDS` lists.
 *
 * A Worker Preview has its own origin, which Discord would have to list. With
 * `AUTH_CALLBACK_ORIGIN` set, its round trip comes back through that origin's
 * `/auth/callback` instead, which hands the code on to the Preview named in
 * the state (a `PREVIEW_SUFFIX` host only). The Preview trades it there: PKCE
 * ties the code to the verifier in its own cookie, so the hand-off carries
 * nothing another host could use.
 */

import { APP_BASE } from 'game-domain/appAddress'
import type { KithBinding } from 'kithtown/client'
import type { Auth, Identity as KitIdentity } from 'kithtown/worker/auth'
import { createAuth } from 'kithtown/worker/auth'
import type { Sql } from 'kithtown/worker/d1'
import { d1Sql } from 'kithtown/worker/d1'
import { AUTH_PATHS, KITH, SIGN_IN_PAGES } from '../../lib/auth/paths'
import { SIGN_IN_FAILED } from '../../lib/auth/signInMark'
import type { SharedDb } from '../shared/db'

export { discordAvatar } from 'kithtown/worker/auth'

/** A Worker Preview of su-srd (`<alias>-su-srd.alxjrvs.workers.dev`): the only hosts a callback hands a code on to. */
const PREVIEW_SUFFIX = '-su-srd.alxjrvs.workers.dev'

export type AuthDeps = {
  sql: Sql
  /** Unset, nobody can sign in with Discord. */
  discord?: { clientId: string; clientSecret: string } | undefined
  /** `AUTH_CALLBACK_ORIGIN`: whose `/auth/callback` Discord returns to. Unset, this origin's. */
  callbackOrigin?: string | undefined
  /**
   * Deletes everything the account holds in the rooms and the shared database:
   * `null` once it is gone, or the refusal to answer (`deleteRoomAccount`).
   */
  removeAccount(who: Identity): Promise<Response | null>
  /** Everything the account holds, by section, for `GET /auth/export-account` (`accountExportOf`). Unset, not served. */
  exportAccount?: ((who: Identity) => Promise<Record<string, unknown> | Response>) | undefined
  /** `ADMIN_DISCORD_IDS`, as `identityOf` reads it. */
  adminIds?: string | undefined
  /** `TEST_AUTH === 'true'`. */
  testAuth: boolean
  /**
   * The `KITH` binding: with it, this site's own sign-in page relays email
   * sign-in to Kith.town's accounts (`handOff.relay`).
   */
  kith?: KithBinding | undefined
  now?: () => number
}

/**
 * Sign in with Kith: Kith is the central account, and this site signs in
 * through it, tying each account to Kith's (`migrations/0017`). Somebody
 * without Discord is named as Kith names them (`centralNames`), so they are
 * one and the same on both, and Kith's calls find their account here by it.
 */
export const HAND_OFF = {
  self: 'salvageunion',
  sites: { [KITH.name]: KITH.handOff },
  trusts: KITH.name,
  centralNames: true,
} as const

/**
 * Who a Worker route's caller is. `discordId` is never null: the rooms key
 * people by it, so a test account (no Discord) answers a stable stand-in,
 * `test:` and the SHA-256 of its email, which no Discord id can equal.
 */
export type Identity = { accountId: string; discordId: string; admin: boolean }

const narrow = ({ accountId, discordId, admin }: KitIdentity): Identity => ({
  accountId,
  discordId,
  admin,
})

/** The kit's `exportAccount`, from the site's, or nothing: unset, the route is not served. */
function exportOf(site: AuthDeps['exportAccount']): {
  exportAccount?: (who: KitIdentity) => Promise<Record<string, unknown> | Response>
} {
  return site ? { exportAccount: (who) => site(narrow(who)) } : {}
}

function authFor(deps: AuthDeps): Auth {
  return createAuth({
    sql: deps.sql,
    discord: deps.discord,
    cookiePrefix: 'su',
    paths: AUTH_PATHS,
    frontDoor: `${APP_BASE}/`,
    failedMark: SIGN_IN_FAILED,
    adminIds: deps.adminIds,
    removeAccount: (who) => deps.removeAccount(narrow(who)),
    ...exportOf(deps.exportAccount),
    activity: true,
    callbackOrigin: deps.callbackOrigin,
    previewSuffix: PREVIEW_SUFFIX,
    testSignIn: deps.testAuth,
    handOff: {
      ...HAND_OFF,
      // Signed out of Kith.town, Sign in lands on this site's own page.
      ownSignIn: SIGN_IN_PAGES.signIn,
      ...(deps.kith ? { relay: deps.kith } : {}),
    },
    ...(deps.now ? { now: deps.now } : {}),
  })
}

/** The answer for an `/auth/*` request, or `null` for a path that is not one. */
export function handleAuth(request: Request, deps: AuthDeps): Promise<Response | null> {
  return authFor(deps).handle(request)
}

/**
 * @public For the rooms and the shared reads' signed-in routes.
 *
 * Who the request's session cookie signs in, or `null`. `admin` is a Discord
 * id `ADMIN_DISCORD_IDS` lists (comma-separated). Mints nothing, and never
 * renews the session: only `/auth/session` sets the cookie again.
 */
export async function identityOf(
  request: Request,
  env: { SHARED: SharedDb; ADMIN_DISCORD_IDS?: string },
  now = Date.now()
): Promise<Identity | null> {
  const who = await authFor({
    sql: d1Sql(env.SHARED),
    adminIds: env.ADMIN_DISCORD_IDS,
    removeAccount: async () => null,
    testAuth: false,
    now: () => now,
  }).identityOf(request)
  return who === null ? null : narrow(who)
}
