#!/usr/bin/env bun
/**
 * check-activity-mappings — the Discord Activity's URL Mappings
 * (`bun run check activity-mappings`, and nightly `activity-mappings-live`).
 *
 * The portal is the only place Discord keeps them, so the repo keeps its copy
 * (apps/web/src/activity/mappings.ts) and the Kith Framework's checks hold the
 * two together (`kithtown/worker/activity/mappings`):
 *
 *   - by default, offline: the list is well formed, has a root, and maps only
 *     this site's hosts (on Dec 15 the portal still pointed at a PR preview,
 *     and the Activity went blank when that preview went away);
 *   - `--live`: each mapping's probe, fetched through Discord's proxy, answers
 *     what its target answers. A portal edit that drifts from the list fails it.
 */

import type { ProbeResult } from 'kithtown/worker/activity/mappings'
import { mappingProblems, probeMappings } from 'kithtown/worker/activity/mappings'
import { ACTIVITY_MAPPINGS } from '../apps/web/src/activity/mappings'

const PORTAL = `https://discord.com/developers/applications/${ACTIVITY_MAPPINGS.clientId}/embedded/url-mappings`

const problems = mappingProblems(ACTIVITY_MAPPINGS)
for (const problem of problems) console.error(`activity-mappings: ${problem}`)
if (problems.length > 0) process.exit(1)

if (!process.argv.includes('--live')) {
  console.log(`activity-mappings: ${ACTIVITY_MAPPINGS.mappings.length} mappings, well formed`)
  process.exit(0)
}

const results: ProbeResult[] = await probeMappings(ACTIVITY_MAPPINGS)
for (const r of results) {
  if (r.skipped) console.log(`activity-mappings: ${r.prefix} has no probe, skipped`)
  else if (r.ok) console.log(`activity-mappings: ${r.prefix} ok (${r.proxied})`)
  else
    console.error(
      `activity-mappings: ${r.prefix} FAILED: ${r.reason} (${r.proxied} vs ${r.direct})`
    )
}
if (results.some((r) => !r.ok)) {
  console.error(`activity-mappings: make the portal match the list: ${PORTAL}`)
  process.exit(1)
}
