/**
 * The strip-control scan (`_stripControls.ts`, C8) on hand-written
 * markup in the forms' class names: a control in the chip group passes; one
 * on the head outside it is `beside`, one in the body `under`; and a control
 * drawn as the sibling of an entity's list item (or of the entity in a slot)
 * is `beside` it, or `under` it when it starts below.
 *
 * happy-dom lays nothing out, so every box is stubbed: an element's `data-top`
 * is its top, each box 20px high and wide.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test'
import { STRIP_CONTROL_SELECTORS, scanStripControls } from '../_stripControls'

const realRect = Element.prototype.getBoundingClientRect

beforeAll(() => {
  Element.prototype.getBoundingClientRect = function (this: Element) {
    const own = this.closest('[data-top]')?.getAttribute('data-top')
    const top = Number(own ?? 0)
    return {
      top,
      bottom: top + 20,
      left: 0,
      right: 20,
      width: 20,
      height: 20,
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

const row = (title: string, chips = '', body = '') =>
  `<div class="su-entity-compact"><div class="su-entity-compact__head"><span class="su-entity-compact__title">${title}</span><div data-chip-group>${chips}</div></div>${body}</div>`

const scan = () => scanStripControls(STRIP_CONTROL_SELECTORS)

describe('strip-control scan', () => {
  test('a control in the chip group passes', () => {
    document.body.innerHTML = `<ul><li data-top="0">${row('Bonesaw', '<button>Copy to…</button>')}</li></ul>`
    expect(scan()).toEqual([])
  })

  test('a control in the item beside the entity is found', () => {
    document.body.innerHTML = `<ul><li data-top="0">${row('Bonesaw')}<select aria-label="Copy Bonesaw to…"></select></li></ul>`
    expect(scan()).toEqual(['beside: select "Copy Bonesaw to…" beside “Bonesaw”'])
  })

  test("a contentful Mini's fields in its body are its host's, not the strip's", () => {
    // A crew lead in Edit: its name, keepsake and facts are fields in its body.
    const token = `<div class="su-entity-mini" data-contentful><span class="su-entity-mini__head"><span class="su-entity-mini__pill"><span class="su-entity-mini__name">Hannah</span><span data-chip-group></span></span></span><div class="su-entity-mini__body"><input aria-label="Edit crew name" /><button>Add crew fact</button></div></div>`
    document.body.innerHTML = `<ul><li data-top="0">${token}</li></ul>`
    expect(scan()).toEqual([])
  })

  test("a MiniGroup's own sections are the group's, not a strip's", () => {
    // A bay: its Mini, then its When Damaged fold, in one bordered group.
    const token = `<div class="su-entity-mini"><span class="su-entity-mini__pill"><span class="su-entity-mini__name">Mech Bay</span><span data-chip-group><button>Dock</button></span></span></div>`
    document.body.innerHTML = `<ul><li data-top="0"><div class="su-mini-group">${token}<section><button>Expand Mech Bay When Damaged</button></section></div></li></ul>`
    expect(scan()).toEqual([])
  })

  test('a control in the body is under the strip', () => {
    document.body.innerHTML = `<ul><li data-top="0">${row('Bonesaw', '', '<div><button>Details</button></div>')}</li></ul>`
    expect(scan()).toEqual(['under: button "Details" under the strip of “Bonesaw”'])
  })

  test("a Mention in an entity's text is its prose, not a control under the strip", () => {
    const prose = '<p>Built for <a class="su-inline-ref" href="/mechs/">Mechs</a>.</p>'
    document.body.innerHTML = `<ul><li data-top="0">${row('Buzzard', '', prose)}</li></ul>`
    expect(scan()).toEqual([])
  })

  test('a sibling item right after an entity’s item is found', () => {
    document.body.innerHTML = `<ul><li data-top="0">${row('Bonesaw')}</li><li data-top="40"><button>Copy to…</button></li></ul>`
    expect(scan()).toEqual(['under: button "Copy to…" under “Bonesaw”, a sibling'])
  })

  test('a control right after an entity in a slot is found', () => {
    document.body.innerHTML = `<div data-top="0"><div data-top="0">${row('Mazona')}</div><button data-top="0">Change</button></div>`
    expect(scan()).toEqual(['beside: button "Change" beside “Mazona”, a sibling'])
  })

  test('a Ledger is a list, not a line: the bar atop it is its own', () => {
    document.body.innerHTML = `<div data-top="0"><div data-top="0"><input aria-label="Find a Mech"><button>Select</button></div><div class="su-entity-compact su-box su-ledger" data-top="40"><span class="su-entity-compact__title">Mechs</span></div></div>`
    expect(scan()).toEqual([])
    document.body.innerHTML = `<div data-top="0"><div class="su-entity-compact su-box su-ledger" data-top="0"><span class="su-entity-compact__title">Mechs</span></div><button data-top="40">Remove</button></div>`
    expect(scan()).toEqual(['under: button "Remove" under “Mechs”, a sibling'])
  })

  test('a Mention in a line of prose beside a frame is the prose’s', () => {
    document.body.innerHTML = `<div data-top="0"><p data-top="0">Or: <span role="button" class="su-inline-ref">Start blank</span></p><div class="su-entity-compact su-box" data-top="40"><span class="su-entity-compact__title">Pilot Class</span></div></div>`
    expect(scan()).toEqual([])
  })

  test('a list of entities passes, and a nested entity is its parent’s', () => {
    document.body.innerHTML = `<ul><li data-top="0">${row('Bonesaw', row('Engineer'))}</li><li data-top="40">${row('Driftwood')}</li></ul>`
    expect(scan()).toEqual([])
  })

  test('an entity in a Card is the Card’s: the Card’s controls beside it pass', () => {
    document.body.innerHTML = `<div class="su-ec-frame" data-top="0"><div>${row('Crew')}</div><button data-top="40">Repair</button></div>`
    expect(scan()).toEqual([])
  })

  test('a prep row’s open card is the card’s own, and a control beside it is still found', () => {
    // An encounter's opponent, its card opened under it by its name (ruleset §1.5).
    const card = `<div data-prep-card><div class="su-ec-frame"><button>Roll</button>${row('Rifle')}</div></div>`
    document.body.innerHTML = `<ul><li data-top="0">${row('Raider')}${card}</li></ul>`
    expect(scan()).toEqual([])
    document.body.innerHTML = `<ul><li data-top="0">${row('Raider')}${card}<button>Edit</button></li></ul>`
    expect(scan()).toEqual(['beside: button "Edit" beside “Raider”'])
  })

  test('a slot ends at a section: the page’s controls beyond it pass', () => {
    document.body.innerHTML = `<div data-top="0"><section data-top="0">${row('Propose a change')}</section><button data-top="40">Tables</button></div>`
    expect(scan()).toEqual([])
  })
})
