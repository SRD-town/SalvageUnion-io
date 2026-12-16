/**
 * The site's root, which the Worker runs first (`wrangler.jsonc`,
 * `RUN_WORKER_FIRST`) for the Discord Activity's launch. The portal's root URL
 * Mapping is this site's root, so the app and its calls reach the Worker by
 * their own paths through Discord's proxy, and Discord launches the Activity
 * at `/` with its `frame_id` and `instance_id`. That launch gets the app's
 * shell (`/build/`), its Union bar hidden from the start: the app sees the
 * launch and runs as the Activity (`src/activity/`), whose screens draw no
 * site bar. Every other visit gets the home page.
 */

import { serveActivityLaunch } from 'kithtown/worker/activity'
import { APP_BASE } from '../lib/appBase'
import { hideUnionBar } from './shellMeta'

type Assets = { fetch(request: Request): Promise<Response> }

/** The root's answer: the app's shell for Discord's launch (the kit's), else the home page. */
export async function serveRoot(request: Request, assets: Assets): Promise<Response> {
  return (
    (await serveActivityLaunch(request, assets, {
      appPath: `${APP_BASE}/`,
      rewrite: hideUnionBar,
    })) ?? assets.fetch(request)
  )
}
