import { at } from './_base'
import { captureJsTotals } from './_bundle'
import { waitForReady } from './_helpers'
import { expect, test } from './fixtures'

// Anonymous on purpose: which chunks load does not depend on who is signed in.
test.use({ account: 'anonymous' })

/**
 * The app's counterpart to `reference-bundle-budget.e2e.ts`: the regression
 * guard for the route-level code splitting turned on in `astro.config.ts`
 * (`TanStackRouterVite({ autoCodeSplitting: true })`).
 *
 * The reference corpus loads on every app route by design (`GameDataReady`
 * calls `SalvageUnionReference.preload('all')`), so what is route-dependent is
 * the app code: each route's component ships as its own chunk. This checks
 * which chunks a route loads, not their total size.
 *
 * A route file that exports its page body pins its tree back into the entry;
 * `routeExports.test.ts` and the `Sheet-` check below catch that.
 */
test.describe('bundle-size budget', { tag: '@pr' }, () => {
  test('route components are split out of the roster', async ({ page }) => {
    const totals = await captureJsTotals(page, async () => {
      await page.goto(at('/'))
      await waitForReady(page)
    })
    expect(totals.count).toBeGreaterThan(0)

    // Other routes' component chunks must not ride along on the roster.
    // These route chunks have unambiguous names, so an eager import of the
    // changelog, the encounter tray or the live sheet into shared code fails
    // here instead of silently widening every route.
    for (const forbidden of ['changelog-', 'encounter-', 'Sheet-']) {
      expect(totals.names.some((n) => n.startsWith(forbidden))).toBe(false)
    }
  })
})
