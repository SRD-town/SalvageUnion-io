import type { Browser, BrowserContext, Page, TestInfo } from '@playwright/test'
import { expect } from '@playwright/test'
import { invitePath } from 'game-domain/entityKinds'
import { openApp } from './_helpers'
import { requireSeam, seamIsPresent, signInFresh } from './fixtures'

/**
 * Running a table needs two people: the Mediator (the spec's own `page`,
 * signed in by `fixtures.ts`) and a second account in a context of its own.
 * These are the steps the Play and signed-in a11y specs share.
 */

/** A Starter Set build copied to the Training Bay, the seed's own step (`gates/lib/appPage.ts`). */
export { copyStarter } from 'gates/lib/appPage'
/**
 * "+ New Game" and the invite link: the seeded account's own steps
 * (`gates/lib/seedAccount.ts`), so a change to either is made once.
 */
export { createGame, makeInviteLink } from 'gates/lib/seedAccount'

/** A second, freshly signed-up account in its own browser context. */
export async function secondAccount(
  browser: Browser,
  testInfo: TestInfo
): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext()
  const page = await context.newPage()
  await openApp(page, '/')
  requireSeam(await seamIsPresent(page), testInfo)
  await signInFresh(page)
  return { context, page }
}

/**
 * Open an invite link by its token and join: joining lands on the Game's own
 * page in Play, `/campaigns/<id>`. Resolves to the Game's id.
 */
export async function joinByInvite(page: Page, token: string): Promise<string> {
  await openApp(page, invitePath(token))
  await page.getByRole('button', { name: 'Join this Game' }).click()
  await page.waitForURL(/\/campaigns\/[^/]+$/, { timeout: 20_000 })
  const id = new URL(page.url()).pathname.split('/').pop()
  if (!id) throw new Error(`No Game id in ${page.url()}`)
  return id
}

/**
 * Assign yourself an unassigned pre-gen from the Game's Crew: the manifest's row
 * naming it that still offers its seal.
 */
async function assignToMe(page: Page, name: string): Promise<void> {
  const seal = page.getByRole('button', { name: /^Assign to me: / })
  const crew = page.getByRole('table', { name: 'Crew' })
  const row = crew.locator('tr', { hasText: name }).filter({ has: seal }).last()
  // At once, with Undo in its toast (r6 C8): the row's seal goes once it lands.
  await row.getByRole('button', { name: /^Assign to me: / }).click()
  await expect(row.getByRole('button', { name: /^Assign to me: / })).toBeHidden({
    timeout: 15_000,
  })
}

/**
 * Start a Starter Set Game, mediate it, take Bonesaw and, with him, his Scrapper. Leaves
 * the page on the Game's own page; resolves to the Game's id and name, which
 * the Play landing's doors are named by ("Open table as Bonesaw in <name>").
 *
 * The Mediator is waited for by the band's Mediate door: it alone says who
 * mediates, with no stamp beside it.
 */
export async function setUpTable(page: Page): Promise<{ gameId: string; gameName: string }> {
  await openApp(page, '/campaigns/')
  await page.getByRole('button', { name: '+ New Game' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Start this Game' }).first().click()
  await page.waitForURL(/\/campaigns\/[^/]+$/, { timeout: 20_000 })
  // The creator is the Mediator, the Game's GM.
  await expect(page.getByRole('link', { name: 'Mediate' })).toBeVisible({ timeout: 20_000 })
  // A pilot and the mech they are in are one row: taking him takes it.
  await assignToMe(page, 'Bonesaw')
  const gameId = new URL(page.url()).pathname.split('/').pop() ?? ''
  const gameName = (await page.getByRole('heading', { level: 1 }).first().innerText()).trim()
  if (!gameId || !gameName) throw new Error(`No Game id or name on ${page.url()}`)
  return { gameId, gameName }
}
