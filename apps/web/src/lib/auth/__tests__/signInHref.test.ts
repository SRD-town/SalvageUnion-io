import { describe, expect, test } from 'bun:test'
import { AUTH_PATHS, KITH, SITE_HOST } from '../paths'
import { signInHref } from '../session'

describe('signInHref', () => {
  test('on salvageunion.io, Sign in is Sign in with Kith', () => {
    expect(signInHref('/build/#/mech', SITE_HOST)).toBe(
      `${AUTH_PATHS.handOff}?from=${KITH.name}&sign-in=1&to=%2Fbuild%2F%23%2Fmech`
    )
  })

  test('on a Preview or local build, Discord’s own round trip', () => {
    expect(signInHref('/build/', 'pr-1-su-srd.alxjrvs.workers.dev')).toBe(
      `${AUTH_PATHS.signIn}?to=%2Fbuild%2F`
    )
    expect(signInHref('/build/', 'localhost')).toBe(`${AUTH_PATHS.signIn}?to=%2Fbuild%2F`)
  })
})
