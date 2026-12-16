import { defineConfig } from '@playwright/test'
import { portFor } from 'gates/ports'
import { sitePreset } from 'jrvs-works-ci/playwright'

/**
 * The app's end-to-end specs: one tree (`e2e/`), one server, one run, on the
 * family's shared preset (`jrvs-works-ci/playwright`), which sets what follows
 * unless noted.
 *
 * - Specs are `e2e/*.e2e.ts`, not `.spec.ts`, so Bun's test runner — which
 *   auto-discovers `.spec.ts` and `.test.ts` — never tries to execute them.
 *   `_`-prefixed modules and `fixtures.ts` are shared helpers. A file filter is
 *   a pattern, so `smoke.e2e.ts` runs `reference-smoke.e2e.ts` and
 *   `app-smoke.e2e.ts` both.
 * - CI serves the BUILT app with `bun run preview`: `wrangler dev` over
 *   `wrangler.jsonc` (one Worker serves the whole site), so the specs run
 *   against the Worker and the `not_found_handling` mode production serves, in
 *   workerd. An existing `dist/` is reused (the PR jobs have just built it).
 *   Locally every spec runs against the one dev server (`bun run dev`),
 *   reused when running, on the checkout's own port
 *   (`packages/gates/lib/ports.ts`: offset in a linked worktree), so a
 *   worktree's run boots and reuses its own server, never another checkout's.
 * - `E2E_BASE_URL` runs the same specs against a deployed origin and boots
 *   nothing; the assertion budget widens there, because every test pays real
 *   network round trips.
 * - In CI a test that fails and then passes on a retry FAILS the run
 *   (`failOnFlakyTests`). Retries stay, so a flake still records its trace,
 *   but they never hide it.
 * - The page's CSP is bypassed (`bypassCSP`). The specs test behaviour and
 *   accessibility, not the policy, and the axe script the a11y spec injects
 *   sits outside the production CSP. `tools/smoke-production.sh` asserts
 *   the CSP that reaches the browser in production.
 * - Service workers are blocked: activating one mid-navigation can abort
 *   `page.goto` with `net::ERR_ABORTED`. A spec about offline opts back in with
 *   `test.use({ serviceWorkers: 'allow' })`.
 * - Chromium runs every spec (`desktop`); a Pixel 7 runs the smoke specs again
 *   (`phone`), because phone layouts (the nav drawer, stacked cards) are what
 *   most players see.
 *
 * One budget for every test: a reference page's islands download the
 * salvageunion-reference data chunks on first intent, so a cold navigation can
 * take a while; 60 s leaves headroom without masking a real hang. A slower spec
 * sets its own: the app's `test` (`e2e/fixtures.ts`) gives each of its
 * tests 90 s, and the a11y and perf specs set theirs.
 *
 * Signed out, the app is read-only, so every spec that builds something
 * signs in through `e2e/fixtures.ts`. Both CI builds that run them, ci.yml's
 * `build-web` (the PR tier, its `@pr` tests) and the nightly `e2e` job (the
 * whole suite), carry the seam, its server half the Worker's `.dev.vars`
 * (`.github/actions/test-build`); a build without it SKIPS those specs.
 * Locally, `bun run dev` always carries the seam, on the Worker that
 * `wrangler dev` runs beside it.
 */

const ci = Boolean(process.env.CI)

export default defineConfig(
  sitePreset({
    port: portFor(),
    dev: 'bun run dev',
    ci: '[ -d dist ] || bun run build; bun run preview',
    phone: /smoke\.e2e\.ts$/,
    overrides: {
      retries: ci ? 2 : 0,
      reporter: ci
        ? [['github'], ['html', { open: 'never', outputFolder: 'playwright-report' }]]
        : 'list',
      use: { video: 'retain-on-failure' },
    },
  })
)
