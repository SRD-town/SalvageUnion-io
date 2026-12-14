import { buildPilot } from './_helpers'
import { createGame } from './_table'
import { fromShelfMenu, moveToGame, openTrainingBay, shelf } from './_trainingBay'
import { expect, test } from './fixtures'

/**
 * The Training Bay — everything you own (ADR-052 §1).
 *
 * Signed in (the default `test` from `fixtures.ts`), so each spec SKIPS with a
 * stated reason in a build with no test sign-in seam and runs for real in the
 * nightly `e2e` job: moving, copying, deleting and importing are all room
 * writes.
 */

test('move a unit into a Game and back: it never leaves the Training Bay', async ({ page }) => {
  await buildPilot(page, 'Runner', 'Shelf Runner')

  // A Game to move it into, started on the Play hub.
  const gameId = await createGame(page, 'Dustbowl Run')

  await openTrainingBay(page)
  const pilots = shelf(page)
  await expect(pilots.getByText('Shelf Runner')).toBeVisible({ timeout: 15_000 })
  // In no Game: no Game chip, and never an "Unassigned" one.
  await expect(pilots.getByText('Unassigned')).toHaveCount(0)

  // In: one pick, no confirm (nothing is linked to it).
  await moveToGame(page, 'Shelf Runner', 'Dustbowl Run')
  // Its Game is its line's Game column, a link to the Game's page in Play.
  const chip = pilots.getByRole('link', { name: 'Dustbowl Run', exact: true })
  await expect(chip).toBeAttached({ timeout: 15_000 })
  await expect(chip).toHaveAttribute('href', new RegExp(`/campaigns/${gameId}$`))

  // Still in the Training Bay, its Game its tag: there is no Showing filter (C13).
  await expect(pilots.getByText('Shelf Runner')).toBeVisible()
  await expect(page.getByLabel('Showing')).toHaveCount(0)

  // Out again: taking it off a table's roster always asks.
  await moveToGame(page, 'Shelf Runner', 'Not in a Game')
  await page.getByRole('alertdialog').getByRole('button', { name: /^Move/ }).click()
  await expect(pilots.getByText('Dustbowl Run')).toHaveCount(0, { timeout: 15_000 })
})

test('copy a pilot from the Starter Set onto the shelf', async ({ page }) => {
  await openTrainingBay(page)

  // The Starter crews are folded under their Slab until its fold opens it (r6 E12).
  await page.getByRole('button', { name: 'Expand Starter crews' }).click()
  await page
    .getByRole('region', { name: 'Starter crews' })
    .getByRole('region', { name: 'Starter Set' })
    .getByRole('link', { name: 'Bonesaw', exact: true })
    .click()
  await page.waitForURL(/\/starter\/pilot\//, { timeout: 15_000 })
  // One press copies, with Undo in its notice (r5 B18), and lands on the copy.
  await page.getByRole('button', { name: 'Make a copy' }).click()
  await page.waitForURL(/\/pilots\//, { timeout: 15_000 })

  await openTrainingBay(page)
  const pilots = shelf(page)
  await expect(pilots.getByText('Bonesaw')).toBeVisible({ timeout: 15_000 })
})

test('export the shelf, and import it back', async ({ page }) => {
  await buildPilot(page, 'Bak', 'Backed Up')
  await openTrainingBay(page)
  const pilots = shelf(page)
  await expect(pilots.getByText('Backed Up')).toBeVisible({ timeout: 15_000 })

  // Export all: one dated backup file.
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Backups: import and export' }).click()
  await page.getByRole('menuitem', { name: 'Export all' }).click()
  const backup = await download
  expect(backup.suggestedFilename()).toMatch(/^salvageunion-backup-\d{4}-\d{2}-\d{2}\.json$/)
  const file = await backup.path()

  // Lose it… A Training Bay unit goes at once, its notice's Undo the way back
  // (r6 E3). The notice is posted once the delete has also left this device's
  // cache; importing before then counts the cached row as a duplicate and
  // skips it.
  await fromShelfMenu(page, 'Backed Up', 'Delete')
  await expect(page.getByText('Deleted Backed Up.')).toBeVisible({ timeout: 15_000 })
  await expect(pilots.getByText('Backed Up')).toHaveCount(0, { timeout: 15_000 })

  // …and import it back from the file.
  await page.locator('input[type="file"]').setInputFiles(file)
  await expect(pilots.getByText('Backed Up')).toBeVisible({ timeout: 20_000 })
})

/**
 * Delete is in each item's ⋯ menu ("More for <name>", then "Delete"). A
 * Training Bay unit goes at once, with no confirm: its notice ("Deleted
 * <name>.") carries the Undo that puts it back (r6 E3).
 */
test('delete a pilot from the Training Bay, and undo a delete', async ({ page }) => {
  await buildPilot(page, 'TBD', 'Delete Me')
  await buildPilot(page, 'OK', 'Keep Me')
  await openTrainingBay(page)
  const pilots = shelf(page)
  // The account's rows arrive from the rooms after the game data is ready.
  await expect(page.getByLabel('Loading saved builds')).not.toBeVisible({ timeout: 20_000 })
  await expect(pilots.getByText('Delete Me')).toBeVisible({ timeout: 15_000 })
  await expect(pilots.getByText('Keep Me')).toBeVisible()

  // The notice names the pilot as its line does, by its callsign (r8 F1).
  await fromShelfMenu(page, 'Delete Me', 'Delete')
  await expect(page.getByText('Deleted Delete Me.')).toBeVisible({ timeout: 15_000 })
  await expect(pilots.getByText('Delete Me')).toHaveCount(0, { timeout: 10_000 })

  await fromShelfMenu(page, 'Keep Me', 'Delete')
  const notice = page.getByText('Deleted Keep Me.')
  await expect(notice).toBeVisible({ timeout: 15_000 })
  await expect(pilots.getByText('Keep Me')).toHaveCount(0, { timeout: 10_000 })
  await page.getByRole('button', { name: 'Undo' }).last().click()
  await expect(pilots.getByText('Keep Me')).toBeVisible({ timeout: 15_000 })
  await expect(pilots.getByText('Delete Me')).toHaveCount(0)
})
