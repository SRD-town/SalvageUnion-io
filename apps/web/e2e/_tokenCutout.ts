import type { Page } from '@playwright/test'
import type { Finding } from './_findings'
import { fromFaults } from './_findings'

/**
 * The cut-out head on every Mini (R45), as the rendered page draws it.
 * Every Mini, Compact and index Compact sets its name on a tab notched into
 * its band's foot, no edge under it. The tab is a hole (`[data-notch]` on
 * the pill, `entity-forms.css`): it paints nothing, and the pill paints
 * nothing under it, so a header-only Mini's tab shows its ground, standing
 * on the pill's foot; a contentful Mini's (N3) pill is the paper under its
 * hole, so the tab opens into its body's paper, as a Compact's opens into
 * its body, and no rule runs between head and body. A pill without
 * `[data-notch]` (a row) paints its tab: a header-only one its ground
 * (`--su-ground`), a contentful one the paper.
 * `findTokenCutouts` returns one finding per fault:
 *
 * - **tab** the name is not on the cut-out (`.su-entity-mini__notch`).
 * - **hole** a hole's tab paints itself, or no hole paints round it (no
 *   `.su-entity-mini__hole`, no `--su-strip` on the pill).
 * - **under** under a hole, the pill is not the paper (contentful) or
 *   paints at all (header-only).
 * - **paper** a painted contentful tab is not the paper.
 * - **cut** a painted header-only tab is not its ground.
 * - **strip** less than `MIN_STRIP` of the paint shows above the tab: the
 *   head reads as a flat bar with the name on it.
 * - **foot** a header-only Mini's tab stops above the pill's foot: its edge
 *   or paint runs under the name.
 * - **open** the tab does not meet the body: a rule (the pill's edge) or a
 *   gap runs between them.
 * - **ground** the body is not the paper, so the tab stands on it as a box
 *   instead of being cut from it.
 * - **plain** a contentful Mini set plain (no strip, no tab: its name on its
 *   own ground) draws a rule under its head, or its body stands on another
 *   ground.
 *
 * The body's frame is R38's (the subtle ink-40), read by `_entityFrames.ts`.
 *
 * A Mini that is not drawn (a closed tab, a collapsed section) is not read,
 * nor a body that is empty (`:empty` hides it).
 */
export type MiniCutoutSelectors = {
  token: string
  /** The contentful Minis among `token`. */
  contentful: string
  pill: string
  notch: string
  body: string
}

export const TOKEN_CUTOUT_SELECTORS: MiniCutoutSelectors = {
  token: '.su-entity-mini',
  contentful: '.su-entity-mini[data-contentful]',
  pill: '.su-entity-mini__pill',
  notch: '.su-entity-mini__notch',
  body: ':scope > .su-entity-mini__body',
}

/** The paint above the tab, in CSS px: the header-only Mini's strip, its edge and padding. */
export const MIN_STRIP = 3

/** Runs in the page and returns plain data: everything it needs is declared inside it. */
export function scanMiniCutouts({
  a,
  minStrip,
}: {
  a: MiniCutoutSelectors
  minStrip: number
}): string[] {
  // The paper as the page resolves it, in the form computed styles report.
  const probe = document.createElement('span')
  probe.style.backgroundColor = 'var(--color-paper)'
  document.body.append(probe)
  const paper = getComputedStyle(probe).backgroundColor
  probe.remove()
  /** The ground a header-only Mini stands on, resolved where it stands. */
  const groundOf = (token: HTMLElement) => {
    const here = document.createElement('span')
    here.style.backgroundColor = 'var(--su-ground)'
    token.append(here)
    const color = getComputedStyle(here).backgroundColor
    here.remove()
    return color
  }
  const faults: string[] = []
  for (const token of document.querySelectorAll<HTMLElement>(a.token)) {
    const pill = token.querySelector<HTMLElement>(a.pill)
    if (!pill) continue
    const pr = pill.getBoundingClientRect()
    if (pr.width === 0 || pr.height === 0) continue
    const name = (token.querySelector('[class*="__name"]')?.textContent ?? pill.textContent ?? '')
      .trim()
      .slice(0, 40)
    const notch = pill.querySelector<HTMLElement>(`:scope > ${a.notch}`)
    if (!notch) {
      faults.push(`tab: ${name}'s name is not on the cut-out`)
      continue
    }
    const contentful = token.matches(a.contentful)
    const ns = getComputedStyle(notch)
    // A contentful Mini may set its name plain (R45): no strip, no tab, the
    // name on the Mini's own ground, which its body shares with no rule
    // between. Paint on either half makes it the cut-out, held to all of it.
    const clear = (c: string) => c === 'rgba(0, 0, 0, 0)' || c === 'transparent'
    const ps0 = getComputedStyle(pill)
    const hole = pill.hasAttribute('data-notch')
    if (hole) {
      if (!clear(ns.backgroundColor)) {
        faults.push(`hole: ${name}'s tab paints ${ns.backgroundColor}, not a hole`)
      }
      if (
        !notch.querySelector('.su-entity-mini__hole') ||
        pill.style.getPropertyValue('--su-strip') === ''
      ) {
        faults.push(`hole: ${name}'s hole paints nothing round it`)
      }
      const under = ps0.backgroundColor
      if (contentful ? under !== paper : !clear(under)) {
        faults.push(
          `under: ${name}'s hole shows ${under}, not ${contentful ? 'the paper' : 'its ground'}`
        )
      }
    } else if (contentful && clear(ps0.backgroundColor) && clear(ns.backgroundColor)) {
      const ground = getComputedStyle(token).backgroundColor
      if (Number.parseFloat(ps0.borderBottomWidth) > 0 && !clear(ps0.borderBottomColor)) {
        faults.push(`plain: ${name}'s head draws a rule over its body`)
      }
      const body = token.querySelector<HTMLElement>(a.body)
      const bodyGround = body ? getComputedStyle(body).backgroundColor : ground
      if (body && !clear(bodyGround) && bodyGround !== ground) {
        faults.push(`plain: ${name}'s body is ${bodyGround}, not its head's ground ${ground}`)
      }
      continue
    }
    if (!hole && contentful && ns.backgroundColor !== paper) {
      faults.push(`paper: ${name}'s tab is ${ns.backgroundColor}, not the paper`)
    }
    if (!hole && !contentful) {
      const ground = groundOf(token)
      if (ns.backgroundColor !== ground) {
        faults.push(`cut: ${name}'s tab is ${ns.backgroundColor}, not its ground ${ground}`)
      }
    }
    const ps = getComputedStyle(pill)
    const nr = notch.getBoundingClientRect()
    const strip = nr.top - (pr.top + Number.parseFloat(ps.borderTopWidth || '0'))
    if (strip < minStrip - 0.25) {
      faults.push(`strip: ${name} shows ${strip.toFixed(1)}px of paint over its tab`)
    }
    if (!contentful) {
      if (Math.abs(pr.bottom - nr.bottom) > 0.5) {
        faults.push(
          `foot: ${name}'s tab stops ${(pr.bottom - nr.bottom).toFixed(1)}px above its foot`
        )
      }
      continue
    }
    const body = token.querySelector<HTMLElement>(a.body)
    const br = body?.getBoundingClientRect()
    if (!body || !br || br.height === 0) continue
    if (Math.abs(br.top - nr.bottom) > 0.5) {
      faults.push(`open: ${name}'s tab stops ${(br.top - nr.bottom).toFixed(1)}px above its body`)
    }
    const ground = getComputedStyle(body).backgroundColor
    if (ground !== paper) {
      faults.push(`ground: ${name}'s body is ${ground}, not the paper its tab is cut from`)
    }
  }
  return faults
}

/** Every Mini's cut-out fault on the page. */
export async function findTokenCutouts(page: Page): Promise<Finding[]> {
  const faults = await page.evaluate(scanMiniCutouts, {
    a: TOKEN_CUTOUT_SELECTORS,
    minStrip: MIN_STRIP,
  })
  return fromFaults(faults, 'cutout')
}
