import type { Page } from '@playwright/test'
import { buildCrawler, editSheet, openApp, openSheetFor } from './_helpers'
import { expect, test } from './fixtures'

/**
 * The NPC designer end to end: build an NPC from a template, assign it to a crawler bay,
 * and unassign it to fall back to the book's crew line (ADR-044).
 *
 * Signed in (the default `test` from `fixtures.ts`), so it SKIPS with a stated
 * reason in a build with no test sign-in seam and runs for real in the nightly
 * `e2e` job: the NPC and its crew link are room writes.
 */

/**
 * The Med Bay's line in the crawler sheet's bays Ledger (R46): the bay, its
 * crew lead, its condition. The crew lead is the book's line until a designed
 * NPC crews the bay.
 */
function medBayCrew(page: Page) {
  return page
    .getByRole('row')
    .filter({ has: page.getByRole('button', { name: 'Med Bay', exact: true }) })
}

test('design an NPC from a template, crew a bay with it, and give the bay back', async ({
  page,
}) => {
  await buildCrawler(page, 'Tin Lizzy')

  // --- N1: Any NPC, from the Veteran ---
  await openApp(page, '/npcs/new')
  // The band names the page; the wizard's step is its h1 (WizShell).
  await expect(page.getByText('Design an NPC', { exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { level: 1, name: /Template/ })).toBeVisible()
  await page.getByRole('radio', { name: 'Start from Veteran' }).click()
  // A template is one page after Template: the name first, its stats and actions below (r6 B3).
  await page.getByRole('button', { name: 'Next: Design' }).click()
  await expect(page.getByLabel(/^Name/)).toBeFocused()
  await expect(page.getByLabel(/Hit Points/)).toHaveValue('9')
  await expect(
    page.getByRole('button', { name: 'Carry Green Laser Rifle (Veteran)' })
  ).toHaveAttribute('aria-pressed', 'true')
  await page.getByLabel(/^Name/).fill('Sergeant Kessler')
  // The live preview's stamp: the form may carry a hidden copy of it too.
  await expect(page.getByText('From Veteran').filter({ visible: true }).first()).toBeVisible()
  await page.getByRole('button', { name: 'Save NPC' }).click()
  await page.waitForURL(/\/build\/npcs\/(?!new)/, { timeout: 20_000 })
  await expect(page.getByRole('heading', { level: 1, name: /Sergeant Kessler/i })).toBeVisible()

  // --- The crawler's Med Bay keeps the book's line until it is crewed ---
  await openSheetFor(page, 'Tin Lizzy')
  const bookCrew = medBayCrew(page)
  await expect(bookCrew).toHaveCount(1)
  await expect(bookCrew).not.toContainText('Sergeant Kessler')
  // The crew lead's cell, the row's first after its bay: the bay's condition
  // chip in the row header shows once the sheet is live, so it is left out.
  const inlineCrewBefore = await bookCrew.getByRole('cell').first().innerText()
  expect(inlineCrewBefore.trim()).not.toBe('')

  // --- N2: Crawler crew, from the Bays section's one Crew… link ---
  await editSheet(page)
  await page.getByRole('link', { name: /design and assign crawler crew/i }).click()
  await page.waitForURL(/\/npcs\/new\?view=crew/, { timeout: 15_000 })
  await page.getByRole('button', { name: 'Design Med Bay crew' }).click()
  await page.getByRole('button', { name: 'Assign Sergeant Kessler to Med Bay' }).click()
  await expect(page.getByRole('radio', { name: 'Med Bay: Sergeant Kessler' })).toBeVisible({
    timeout: 15_000,
  })

  // The bay's line names the NPC in place of its inline crew.
  await openSheetFor(page, 'Tin Lizzy')
  const crewNow = medBayCrew(page)
  await expect(crewNow).toHaveCount(1)
  await expect(crewNow).toContainText('Sergeant Kessler')

  // --- Unassign: the link goes; the NPC and the book's line both survive ---
  await editSheet(page)
  await page.getByRole('link', { name: /design and assign crawler crew/i }).click()
  await page.getByRole('radio', { name: 'Med Bay: Sergeant Kessler' }).click()
  await page.getByRole('button', { name: 'Unassign Sergeant Kessler from Med Bay' }).click()
  await expect(page.getByRole('button', { name: 'Design Med Bay crew' })).toBeVisible({
    timeout: 15_000,
  })

  await openSheetFor(page, 'Tin Lizzy')
  // The Gate: the inline crew is back byte for byte (P7 section 4).
  const crewAfter = medBayCrew(page)
  await expect(crewAfter).toHaveCount(1)
  await expect(crewAfter).not.toContainText('Sergeant Kessler')
  expect(await crewAfter.getByRole('cell').first().innerText()).toBe(inlineCrewBefore)
  await expect(page.getByText('Homebrew')).toHaveCount(0)

  // The NPC is still in the Mediator's Kit, on Campaigns.
  await openApp(page, '/campaigns/')
  await expect(
    page
      .getByRole('region', { name: 'Mediator’s Kit' })
      .getByRole('region', { name: 'NPCs' })
      .getByRole('link', { name: 'Sergeant Kessler', exact: true })
  ).toBeVisible({ timeout: 15_000 })
})
