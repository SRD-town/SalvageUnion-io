/**
 * Every route of the site Worker (`astro/build/workerRoutes.ts`): the route
 * Astro matched, by its pattern, answers with the Worker's bindings.
 */

import { env } from 'cloudflare:workers'
import type { APIRoute } from 'astro'
import type { Env } from '../../src/worker/env'
import { SERVE } from '../../src/worker/routes'
import { workerRouteAt } from '../../src/worker/routeTable'

/** The adapter's `locals.cfContext` (`@astrojs/cloudflare`), typed here: this tsconfig has the DOM's globals, not workerd's. */
type CfLocals = { cfContext?: { waitUntil(work: Promise<unknown>): void } }

export const ALL: APIRoute = ({ request, routePattern, locals }) => {
  const ctx = (locals as CfLocals).cfContext
  return SERVE[workerRouteAt(routePattern)](
    request,
    env as unknown as Env,
    ctx ? (work) => ctx.waitUntil(work) : undefined
  )
}
