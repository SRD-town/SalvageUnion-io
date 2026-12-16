/**
 * The Discord Activity's URL Mappings, as the developer portal holds them
 * (discord.com/developers/applications/1442878052823470172/embedded/url-mappings).
 * Discord has no API to read them, so this list is the repo's copy: the
 * browser maps it (`./frame.ts`), `activity-mappings` checks it on every PR
 * (well formed, only this site's hosts, never a preview build), and the
 * nightly `activity-mappings-live` holds the portal to it through Discord's
 * proxy. Change the portal and this list together.
 */

import type { ActivityMappings } from 'kithtown/worker/activity/mappings'

export const ACTIVITY_MAPPINGS: ActivityMappings = {
  clientId: '1442878052823470172',
  hosts: ['salvageunion.io', 'assets.salvageunion.io'],
  mappings: [
    { prefix: '/art', target: 'assets.salvageunion.io', probe: '/chassis/mule.webp' },
    { prefix: '/auth', target: 'salvageunion.io/auth', probe: '/activity' },
    {
      prefix: '/assets',
      target: 'salvageunion.io/assets',
      probe: '/kith-probe-missing.js',
      expect: 404,
    },
    // POST-only: nothing to GET, so the live check skips it.
    { prefix: '/__errors', target: 'salvageunion.io/__errors' },
    { prefix: '/', target: 'salvageunion.io', probe: '/robots.txt' },
  ],
}
