/**
 * Whether this page runs in the Discord Activity's frame, and what it must do
 * there. Discord serves the frame from `<client id>.discordsays.com`, whose
 * proxy reaches this site by the portal's URL Mappings and blocks every host
 * it does not map. The app runs there as the Activity (`../main.tsx`,
 * `./ActivityBoot.tsx`). The kit (`kithtown/worker/activity/browser`) does
 * the work; this site names its routes and mappings.
 */

import { routeInApp } from 'game-domain/appAddress'
import type { ActivityLinkTarget } from 'kithtown/worker/activity/browser'
import {
  activityLinkTarget as kitLinkTarget,
  mapActivityUrls as kitMapUrls,
} from 'kithtown/worker/activity/browser'
import { browserMappings } from 'kithtown/worker/activity/mappings'
import { ACTIVITY_MAPPINGS } from './mappings'

export { inActivityFrame } from 'kithtown/worker/activity/browser'

/**
 * In the frame, sends the art host's requests and `src` attributes through
 * the `/art` URL Mapping (`./mappings.ts`, what the portal holds). The SDK
 * loads only there.
 */
export async function mapActivityUrls(hostname: string): Promise<void> {
  await kitMapUrls(hostname, browserMappings(ACTIVITY_MAPPINGS), async () => {
    const { patchUrlMappings } = await import('@discord/embedded-app-sdk')
    return patchUrlMappings
  })
}

/**
 * Where a pressed link goes in the Activity: a route of the app, or a page
 * outside it, made absolute on the site (the frame's own origin is Discord's
 * proxy, which a browser outside Discord cannot open).
 */
export function activityLinkTarget(
  href: string,
  frameOrigin: string,
  siteOrigin: string
): ActivityLinkTarget | null {
  return kitLinkTarget(href, frameOrigin, siteOrigin, (path) => routeInApp(path) !== null)
}
