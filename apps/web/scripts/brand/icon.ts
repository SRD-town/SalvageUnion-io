/**
 * The SU app icon: the stencil SU over the book's five chapter colours, set in
 * Kith.town's sign frame, so SalvageUnion.io's icon reads as one of the family's
 * (kith-town/kith-town `brand/README.md`, "kith-icon-frame-*"; Jrvs picked
 * this, option B, on Dec 16). SU keeps its own ink, paper and chapter colours.
 *
 * Drawn on the frame's 64-unit square. Outside the frame is transparent; the
 * ink ground fills the frame only. The apple-touch icon (`tile`) and the
 * maskable icon fill the whole square, since iOS paints transparent corners
 * black and Android crops to its own shape.
 */
import { color } from '../../src/design/tokens'
import type { Rect } from './mark'
import { FOOT_TONES, GLYPHS_WIDTH, S_CUTS, S_STROKES, U_CUTS, U_STROKES } from './mark'

/** Kith.town's sign frame (no screws): `brand/svg/kith-icon-frame-*.svg`, copied verbatim. */
const FRAME =
  'M52.77,3.63Q54.63,9.37 60.37,11.23L61.2,11.5L61.2,52.5L60.37,52.77Q54.63,54.63 52.77,60.37L52.5,61.2L11.5,61.2L11.23,60.37Q9.37,54.63 3.63,52.77L2.8,52.5L2.8,11.5L3.63,11.23Q9.37,9.37 11.23,3.63L11.5,2.8L52.5,2.8L52.77,3.63ZM13.22,5.2Q11.01,11.01 5.2,13.22L5.2,50.78Q11.01,52.99 13.22,58.8L50.78,58.8Q52.99,52.99 58.8,50.78L58.8,13.22Q52.99,11.01 50.78,5.2L13.22,5.2Z'
/** The ground inside the frame: the frame's outline, scooped corners and all. */
const GROUND =
  'M11.463,2.8H52.537A11.8,11.8 0 0 0 61.2,11.463V52.537A11.8,11.8 0 0 0 52.537,61.2H11.463A11.8,11.8 0 0 0 2.8,52.537V11.463A11.8,11.8 0 0 0 11.463,2.8Z'

/** The stencil SU: 34 units wide, centred, its middle 27 units down. */
const GLYPH_WIDTH = 34
const GLYPH_MIDDLE = 27
/** Where the chapter foot starts; it runs under the frame's foot. */
const FOOT_TOP = 46.5
/**
 * The maskable icon draws the framed icon at this scale about the centre, so
 * the frame's corners stay inside Android's safe circle (radius 40%).
 */
const MASKABLE_SCALE = 0.72

/**
 * Rects as one path: overlapping strokes in a single path fill without the
 * hairline seams separate rects leave when a rasterizer anti-aliases them.
 */
const path = (rects: readonly Rect[], fill: string) =>
  `<path fill="${fill}" d="${rects.map(([x, y, w, h]) => `M${x} ${y}h${w}v${h}h${-w}Z`).join('')}"/>`

function glyphs(): string {
  const scale = GLYPH_WIDTH / GLYPHS_WIDTH
  const left = 32 - GLYPH_WIDTH / 2
  const top = GLYPH_MIDDLE - 50 * scale
  const strokes = path([...S_STROKES, ...U_STROKES], color.paper)
  const cuts = path([...S_CUTS, ...U_CUTS], color.ink)
  return `<g transform="translate(${left} ${top}) scale(${scale.toFixed(5)})">${strokes}${cuts}</g>`
}

function foot(): string {
  const left = 2.8
  const step = (64 - 2 * left) / FOOT_TONES.length
  const bands = FOOT_TONES.map(
    (fill, i) =>
      `<rect x="${(left + i * step).toFixed(2)}" y="${FOOT_TOP}" width="${(step + 0.3).toFixed(2)}" height="${64 - FOOT_TOP}" fill="${fill}"/>`
  ).join('')
  return `<g clip-path="url(#su-icon-ground)">${bands}</g>`
}

export type IconOptions = {
  /** The SVG's `<title>`; empty for rasters. */
  title: string
  /** Full-bleed ink ground: `apple-touch-icon` (iOS paints transparent corners black). */
  tile?: boolean
  /** The manifest's maskable icon: full bleed, the framed icon inside the safe zone. */
  maskable?: boolean
}

export function iconSvg({ title, tile = false, maskable = false }: IconOptions): string {
  const art = [
    `<path fill="${color.ink}" d="${GROUND}"/>`,
    foot(),
    `<path fill="${color.paper}" fill-rule="evenodd" d="${FRAME}"/>`,
    glyphs(),
  ].join('')
  const full = tile || maskable
  const body = maskable
    ? `<g transform="translate(32 32) scale(${MASKABLE_SCALE}) translate(-32 -32)">${art}</g>`
    : art
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 64 64" shape-rendering="geometricPrecision">',
    `<title>${title}</title>`,
    `<defs><clipPath id="su-icon-ground"><path d="${GROUND}"/></clipPath></defs>`,
    full ? `<rect width="64" height="64" fill="${color.ink}"/>` : '',
    body,
    '</svg>\n',
  ].join('')
}
