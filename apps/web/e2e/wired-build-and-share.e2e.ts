import { BASE } from './_base'
import {
  assignCrawlerOnPilotSheet,
  assignedUnit,
  assignPilotOnMechSheet,
  buildCrawler,
  buildMech,
  buildPilot,
  openSheetFor,
} from './_helpers'
import { expect, test } from './fixtures'

/**
 * Wired build, then the share round-trip, against the LiveSheet shell.
 *
 * **The two halves are two tests on purpose.** The wiring test is about the
 * live sheets; the share test is about the live public sheet
 * ([ADR-032](../../../docs/adr/032-public-read-only-sheets.md)), which is
 * the only way to share
 * ([ADR-036](../../../docs/ARCHITECTURE.md#decisions)).
 *
 * Both are signed in (the default `test` from `fixtures.ts`), so both SKIP with
 * a stated reason in a build with no test sign-in seam and run for real in the
 * nightly `e2e` job, which provisions one. Publishing is a room write,
 * and reading the page back is the deliberately unauthenticated
 * `publicSheet.get` — so the share test needs a Worker backend.
 *
 * The account's rows persist across page navigations inside one context, so building
 * entities before wiring works without state plumbing. Each test gets a fresh
 * context and a fresh account, which is why the second test builds its own
 * pilot rather than inheriting the first test's.
 */

test('wire pilot + mech + crawler on the live sheets', async ({ page }) => {
  await buildPilot(page, 'Sparks', 'Mira Voss')
  await buildMech(page, 'Iron Fist')
  await buildCrawler(page, 'Iron Wagon')

  // --- Wire the pilot from the mech sheet's rail ---
  await openSheetFor(page, 'Iron Fist')
  // Unwired mech sheet is loaded — the poster hero shows the mech name.
  await expect(page.getByRole('heading', { name: 'Iron Fist' }).first()).toBeVisible()
  await assignPilotOnMechSheet(page, 'Mira Voss')

  // Wiring flips the composition mode: the pilot's relation chip now links to
  // the wired pilot's sheet (the mobile segment switch is asserted at 390 in
  // the segment spec).
  await expect(assignedUnit(page, 'Mira Voss')).toBeVisible()

  // --- the relation chip navigates (TanStack Link, client-side) to the pilot sheet ---
  await assignedUnit(page, 'Mira Voss').click()
  await page.waitForURL(/\/build\/pilots\/(?!new)/, { timeout: 10_000 })

  // There is deliberately no top-bar "edit this pilot" link: the Live Sheet is
  // itself the Free Edit surface under ADR-021, edited in place per section.
  // `Sheet-topbar-segments.test.tsx` pins its ABSENCE, so asserting it here
  // would contradict a unit test rather than guard anything.
  await expect(page.getByRole('link', { name: /edit this pilot/i })).toHaveCount(0)

  // --- Wire the crawler from the pilot sheet's rail ---
  await assignCrawlerOnPilotSheet(page, 'Iron Wagon')

  // The mech is still on the pilot sheet's Related units (full wired
  // composition): its relation chip, `MECH | Iron Fist`, a link to its sheet,
  // because the point of this line is that the mech is STILL WIRED and
  // reachable after the crawler was assigned (C11).
  await expect(assignedUnit(page, 'Iron Fist')).toBeVisible()
})

test('publish the live public sheet and open it with no account', async ({ page, browser }) => {
  // A public pilot is the whole round-trip; the wiring above is the other
  // test's subject, so this one builds only what it shares.
  await buildPilot(page, 'Sparks', 'Mira Voss')
  await openSheetFor(page, 'Mira Voss')

  // Sharing is a dialog on the sheet, not a screen you navigate to.
  await page.getByRole('button', { name: /share this pilot/i }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()

  // Snapshots are retired: nothing in the dialog mints one.
  await expect(dialog.getByRole('button', { name: /snapshot/i })).toHaveCount(0)

  // Who can see it: the same control every player thing opens.
  await dialog.getByRole('radio', { name: /^public/i }).check()

  // The link appears only once the server has the sheet as public.
  await expect(
    dialog.getByRole('button', { name: /copy public link/i }),
    'The copy control appears only once publicSheet.setPublic succeeded.'
  ).toBeVisible()
  // The address is st-share's readonly field (Playwright reads through its shadow root).
  const link = (await dialog.locator('st-share [part="url"]').inputValue()).trim()
  // An app route, under the app's base (ADR-048).
  expect(link).toMatch(new RegExp(`^https?://[^/]+${BASE}/p/pilot/[^/]+$`))

  // --- Open it in a context with no account at all ---
  // At a desktop's width, where the band runs up behind the area rail (r7 G1).
  const visitor = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  try {
    const publicPage = await visitor.newPage()
    await publicPage.goto(link)
    await publicPage.waitForLoadState('domcontentloaded')
    await expect(publicPage.getByText('Mira Voss').first()).toBeVisible({ timeout: 15_000 })
    // Read-only: a visitor gets no Share control and no way to edit.
    await expect(publicPage.getByRole('button', { name: /share this pilot/i })).toHaveCount(0)
    // The read-only banner is in sight, not under the chapter band: a press
    // at its middle lands on it.
    const banner = publicPage.getByRole('note', { name: 'Read-only sheet' })
    await expect(banner).toBeVisible()
    expect(
      await banner.evaluate((note) => {
        const box = note.getBoundingClientRect()
        const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
        return hit !== null && note.contains(hit)
      }),
      'The chapter band covered the read-only banner.'
    ).toBe(true)
  } finally {
    await visitor.close()
  }
})
