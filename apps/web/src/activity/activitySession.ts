/**
 * The Discord Activity's start (ADR-051's Play, moved into Discord): where
 * the frame was launched, who signs in, and who else is in it.
 *
 * Discord opens the Activity in a frame on `<client id>.discordsays.com`,
 * whose proxy reaches this site through the portal's URL Mappings. Sign-in is
 * the Embedded App SDK's: `authorize` gives a code, the Worker trades it for
 * a session and an access token (`POST /auth/activity`), and `authenticate`
 * takes the token. No sign-in screen: the player is already in Discord.
 *
 * The kit's (`kithtown/worker/activity/browser`) on this site's sign-in path
 * and words. Kept apart from the SDK's class so a test drives it with a stand-in.
 */

import type { ActivityPerson, SdkForSignIn } from 'kithtown/worker/activity/browser'
import {
  activityClientId as kitClientId,
  signInActivity as kitSignIn,
} from 'kithtown/worker/activity/browser'
import { AUTH_PATHS } from '../lib/auth/paths'
import { activityCopy } from '../messages/activity'

export type { ActivityPerson, SdkForSignIn } from 'kithtown/worker/activity/browser'
export {
  ActivitySignInError,
  launchOf,
  layoutModeOf,
  personOf,
} from 'kithtown/worker/activity/browser'

/** The Worker's client id for the SDK; `null` where sign-in is not set up. */
export function activityClientId(fetcher: typeof fetch = fetch): Promise<string | null> {
  return kitClientId(AUTH_PATHS.activity, fetcher)
}

/**
 * Signs the player in (the kit's `signInActivity`, on this site's path and
 * words). Answers who signed in; the session is the frame's cookie.
 */
export function signInActivity(
  sdk: SdkForSignIn,
  clientId: string,
  fetcher: typeof fetch = fetch
): Promise<ActivityPerson> {
  return kitSignIn(sdk, clientId, {
    path: AUTH_PATHS.activity,
    refused: activityCopy('refused'),
    fetcher,
  })
}
