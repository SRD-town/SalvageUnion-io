/**
 * The Discord Activity as the app sees it: whether the app runs as the
 * Activity, who signed in, who else is in it, how Discord shows the frame,
 * and the one way out of the frame (`openOutside`). The boot (`./ActivityBoot.tsx`)
 * fills it once the SDK has signed the player in; the root (`routes/__root`)
 * reads it to draw the Activity's shell in place of the site's.
 *
 * A module store, not React context: the shell, the routes and the link
 * handler all read it, and none of them sits inside another's tree.
 */

import { GAMES_ROOT } from 'game-domain/appAddress'
import type { ActivityState } from 'kithtown/worker/activity/browser'
import { createActivityStore } from 'kithtown/worker/activity/browser'
import { useSyncExternalStore } from 'react'

export type { ActivityState }

/** The Activity's home, where it opens: the Games at this table. */
export const ACTIVITY_HOME = `${GAMES_ROOT}/`

/** The one Activity of this page (the kit's store). */
export const activityStore = createActivityStore()

/** The signed-in Activity, or `null` on the site. */
export function useActivity(): ActivityState | null {
  return useSyncExternalStore(activityStore.subscribe, activityStore.get, activityStore.get)
}
