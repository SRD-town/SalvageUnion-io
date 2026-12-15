/**
 * The Mini cut-out scan (`_tokenCutout.ts`) on hand-written markup
 * in the Mini's class names: a tab of paper with the paint over it, opening
 * into a paper body, passes; each way the head
 * goes flat is its own fault.
 *
 * happy-dom lays nothing out, so every box is stubbed: an element's
 * `data-box="top bottom"` is its box, each 100px wide.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test'
import { MIN_STRIP, scanMiniCutouts, TOKEN_CUTOUT_SELECTORS } from '../_tokenCutout'

const realRect = Element.prototype.getBoundingClientRect

beforeAll(() => {
  Element.prototype.getBoundingClientRect = function (this: Element) {
    const [top = 0, bottom = 0] = (this.getAttribute('data-box') ?? '0 0').split(' ').map(Number)
    return {
      top,
      bottom,
      left: 0,
      right: 100,
      width: 100,
      height: bottom - top,
      x: 0,
      y: top,
    } as DOMRect
  }
})

afterAll(() => {
  Element.prototype.getBoundingClientRect = realRect
  // The document is shared with every later file in the run: leave it empty.
  document.body.innerHTML = ''
})

beforeEach(() => {
  document.body.innerHTML = ''
})

const PAPER = 'rgb(251, 250, 247)'
const BAND = 'rgb(115, 201, 230)'

/** The page's paper, which the scan resolves through `--color-paper`. */
const withPaper = (html: string) => `<style>:root { --color-paper: ${PAPER} }</style>${html}`

type Parts = {
  notch?: boolean
  notchBg?: string
  /** The tab's top and foot; the pill runs 0 to 24 with a 1.5px edge on top. */
  tab?: [number, number]
  bodyTop?: number
  bodyBg?: string
}

const token = ({
  notch = true,
  notchBg = PAPER,
  tab = [5, 24],
  bodyTop = 24,
  bodyBg = PAPER,
}: Parts = {}) => {
  const name = '<span class="su-entity-mini__name">Mule</span>'
  const head = notch
    ? `<span class="su-entity-mini__notch" data-box="${tab.join(' ')}" style="background-color: ${notchBg}">${name}</span>`
    : name
  return `<div class="su-entity-mini" data-contentful><span class="su-entity-mini__head"><span class="su-entity-mini__pill" data-box="0 24" style="background-color: ${BAND}; border-top-width: 1.5px">${head}</span></span><div class="su-entity-mini__body" data-box="${bodyTop} 80" style="background-color: ${bodyBg}">Text</div></div>`
}

const GROUND = 'rgb(239, 235, 228)'

/** A header-only Mini: the tab is its ground, on the pill's foot (no edge under it). */
const headerToken = ({ notchBg = GROUND, tab = [5, 24] }: Parts = {}) =>
  `<style>:root { --su-ground: ${GROUND} }</style><a class="su-entity-mini"><span class="su-entity-mini__pill" data-box="0 24" style="background-color: ${BAND}; border-top-width: 1.5px"><span class="su-entity-mini__notch" data-box="${tab.join(' ')}" style="background-color: ${notchBg}"><span class="su-entity-mini__name">Mule</span></span></span></a>`

const scan = () => scanMiniCutouts({ a: TOKEN_CUTOUT_SELECTORS, minStrip: MIN_STRIP })

/** A Mini whose tab is a hole: the pill paints only its `--su-strip` round it. */
const asHole = (html: string, pillBg: string, painted = true) =>
  html
    .replace('class="su-entity-mini__pill"', 'class="su-entity-mini__pill" data-notch=""')
    .replace(
      `background-color: ${BAND}`,
      `background-color: ${pillBg}${painted ? `; --su-strip: ${BAND}` : ''}`
    )
    .replace(
      '<span class="su-entity-mini__name">Mule</span>',
      `<span class="su-entity-mini__name">Mule</span>${painted ? '<span class="su-entity-mini__hole"></span>' : ''}`
    )
const holeToken = ({ pillBg, notchBg = 'transparent' }: { pillBg: string; notchBg?: string }) =>
  asHole(token({ notchBg }), pillBg)

describe('token cut-out scan', () => {
  test("a hole over the pill's paper, opening into a paper body, passes", () => {
    document.body.innerHTML = withPaper(holeToken({ pillBg: PAPER }))
    expect(scan()).toEqual([])
  })

  test('a header-only hole on its foot, the pill clear, passes; one that paints nothing is found', () => {
    document.body.innerHTML = withPaper(
      asHole(headerToken({ notchBg: 'transparent' }), 'transparent')
    )
    expect(scan()).toEqual([])
    document.body.innerHTML = withPaper(
      asHole(headerToken({ notchBg: 'transparent' }), 'transparent', false)
    )
    expect(scan()).toEqual(["hole: Mule's hole paints nothing round it"])
  })

  test('a hole that paints itself, or shows no paper, is found', () => {
    document.body.innerHTML = withPaper(holeToken({ pillBg: 'transparent', notchBg: GROUND }))
    expect(scan()).toEqual([
      `hole: Mule's tab paints ${GROUND}, not a hole`,
      "under: Mule's hole shows transparent, not the paper",
    ])
  })

  test('a paper tab under the paint, opening into a paper body in the band, passes', () => {
    document.body.innerHTML = withPaper(token())
    expect(scan()).toEqual([])
  })

  test('a name on the paint, no tab, is found', () => {
    document.body.innerHTML = withPaper(token({ notch: false }))
    expect(scan()).toEqual(["tab: Mule's name is not on the cut-out"])
  })

  test('a tab that is not the paper is found', () => {
    document.body.innerHTML = withPaper(token({ notchBg: 'rgb(40, 32, 25)' }))
    expect(scan()).toEqual(["paper: Mule's tab is rgb(40, 32, 25), not the paper"])
  })

  test('a thin strip of paint over the tab is found', () => {
    document.body.innerHTML = withPaper(token({ tab: [3.5, 24] }))
    expect(scan()).toEqual(['strip: Mule shows 2.0px of paint over its tab'])
  })

  test("a rule under the tab, the pill's edge, is found", () => {
    document.body.innerHTML = withPaper(token({ tab: [5, 22.5] }))
    expect(scan()).toEqual(["open: Mule's tab stops 1.5px above its body"])
  })

  test("a body on the page's ground, not the tab's paper, is found", () => {
    document.body.innerHTML = withPaper(token({ bodyBg: 'rgb(239, 235, 228)' }))
    expect(scan()).toEqual([
      "ground: Mule's body is rgb(239, 235, 228), not the paper its tab is cut from",
    ])
  })

  test('a Mini that is not drawn is not read', () => {
    document.body.innerHTML = withPaper(
      token({ notch: false }).replace('data-box="0 24"', 'data-box="0 0"')
    )
    expect(scan()).toEqual([])
  })

  test('a header-only tab of its ground, on the foot, passes', () => {
    document.body.innerHTML = withPaper(headerToken())
    expect(scan()).toEqual([])
  })

  test("a header-only tab over the pill's edge, short of its foot, is found", () => {
    document.body.innerHTML = withPaper(headerToken({ tab: [5, 22.5] }))
    expect(scan()).toEqual(["foot: Mule's tab stops 1.5px above its foot"])
  })

  test('a header-only tab that is not its ground is found', () => {
    document.body.innerHTML = withPaper(headerToken({ notchBg: PAPER }))
    expect(scan()).toEqual([`cut: Mule's tab is ${PAPER}, not its ground ${GROUND}`])
  })

  /** A contentful Mini set plain (R45): no paint on its pill or tab, on `ground`. */
  const plainToken = ({ rule = false, bodyBg = 'transparent' } = {}) =>
    `<div class="su-entity-mini" data-contentful style="background-color: ${GROUND}"><span class="su-entity-mini__head"><span class="su-entity-mini__pill" data-box="0 24" style="background-color: transparent${rule ? '; border-bottom: 1px solid rgb(20, 20, 20)' : ''}"><span class="su-entity-mini__notch" data-box="5 24" style="background-color: transparent"><span class="su-entity-mini__name">Mule</span></span></span></span><div class="su-entity-mini__body" data-box="24 80" style="background-color: ${bodyBg}">Text</div></div>`

  test('a plain name on the Mini’s own ground, its body sharing it, passes', () => {
    document.body.innerHTML = withPaper(plainToken())
    expect(scan()).toEqual([])
    document.body.innerHTML = withPaper(plainToken({ bodyBg: GROUND }))
    expect(scan()).toEqual([])
  })

  test('a plain head that rules over its body is found', () => {
    document.body.innerHTML = withPaper(plainToken({ rule: true }))
    expect(scan()).toEqual(["plain: Mule's head draws a rule over its body"])
  })

  test('a plain head over a body of another ground is found', () => {
    document.body.innerHTML = withPaper(plainToken({ bodyBg: PAPER }))
    expect(scan()).toEqual([`plain: Mule's body is ${PAPER}, not its head's ground ${GROUND}`])
  })
})
