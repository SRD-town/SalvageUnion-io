/**
 * PlayBar — the Cockpit's top bar: back to the Game's page, `ChevronLeft` and
 * "Game" (solo, "Play", back to the Play hub; ADR-052 §6), the
 * screen's title (the Game's name, or the pilot's), the role stamp
 * (the Mediator's screen says MEDIATOR, a solo one SOLO), the ONLINE stamp
 * while play reaches the server, then the Situation switch (On foot /
 * Boarded / Downtime, the `situation` slot), and at the end the Stop Sign
 * (in a Game), the Discord channel button and ⋯ (the `stop`, `channel` and
 * `menu` slots).
 *
 * The bar is the screen's chapter band, in its
 * phase's colour (`tone`, `PHASE_TONE`: on foot the pilot's orange, Boarded
 * the mech's green, Downtime the Cantina's pink), speckled, with the title
 * notched into its foot on a cut-out that is a hole (`play/bar.css`): the
 * band paints nothing, the cut-out paints the band round itself, so the
 * title stands on whatever the bar stands on, in ink. Its
 * foreground is whichever of ink and paper prints on the band (ruleset
 * §3.8); a band that prints paper is an ink ground (`data-ground`, chrome
 * K1), so the outlined buttons on it draw in paper. The colour crossfades
 * between phases (`.su-play-band`, `play/bar.css`). Below `lg` the title
 * takes its own line under the controls (`play/bar.css`, by the line's
 * order), so its cut-out still sits on the band's foot.
 *
 * Presentational: what goes in the slots is the screen's. Everything on the
 * line is one Size, Compact (ruleset §4.7): the stamps (role, ONLINE,
 * read-only) keep the Compact rung's type and take the line's height
 * (`play/bar.css`), their text centred, so they stand as tall as the buttons
 * beside them.
 */

import type { CSSProperties, ReactNode } from 'react'
import type { ChapterTone } from '../components/index'
import { Badge, Button, capsLabel, tokens } from '../components/index'
import { cn } from '../lib/cn'
import type { PlayReadOnly } from './play.model'
import { liveLabel, pausedBand, phaseBand } from './play.model'

/**
 * The band: its controls on a line, the title's cut-out flush with its foot
 * (`play/bar.css` stands its items on the foot, lifts every other item off
 * it, so the line keeps one centre, and sets its gaps and padding by the
 * width).
 */
const BAR = {
  display: 'flex',
  isolation: 'isolate',
  minWidth: 0,
  position: 'relative',
} satisfies CSSProperties

const BACK = {
  alignItems: 'center',
  display: 'inline-flex',
  flexShrink: 0,
  gap: tokens.space[2],
} satisfies CSSProperties

/**
 * The notch: the title on a cut-out that is a hole, in ink, flush with the
 * band's foot, as `ChapterBand`'s title sits on a page's band. Its line is
 * the controls' line (`.su-play-bar__notch`, `play/bar.css`), so the title's
 * text centres with the chips and buttons beside it. The paint round the
 * hole stands outside the cut-out, so the text clips inside it (`CLIPS`).
 */
const TITLE = {
  color: 'var(--color-ink)',
  margin: 0,
  minWidth: 0,
} satisfies CSSProperties
const CLIPS = {
  display: 'block',
  // Across only, so a tall glyph (É, Q) still shows above and below its line.
  overflowX: 'clip',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
} satisfies CSSProperties
const TITLE_CAPS = capsLabel({ size: 'readout' })

/**
 * The phone's title, "Moth · Ines Park": the callsign is never cut (r5 B13),
 * only what follows it gives way. A flex line whose callsign never shrinks
 * and whose rest can shrink to nothing, so the title's least width is the
 * callsign's.
 */
const LINE_TITLE = {
  display: 'flex',
  minWidth: 'min-content',
  whiteSpace: 'nowrap',
} satisfies CSSProperties
const KEEPS = { flexShrink: 0, whiteSpace: 'nowrap' } satisfies CSSProperties
const GIVES_WAY = {
  minWidth: 0,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
} satisfies CSSProperties

/** A title split where it gives way: before its first " · ", and the rest. */
function callsignFirst(title: string): [string, string] | null {
  const at = title.indexOf(' · ')
  return at <= 0 ? null : [title.slice(0, at), title.slice(at)]
}

/**
 * A bar stamp (role, ONLINE, read-only): the ink plate, never rust (ruleset
 * §3.1). Its height is the line's (`.su-play-bar__stamp`, `play/bar.css`).
 */
const ONLINE = { flexShrink: 0, whiteSpace: 'nowrap' } satisfies CSSProperties

const STAMP = 'su-play-bar__stamp'
const NOTCH = 'su-play-bar__notch'

const SLOT = {
  alignItems: 'center',
  display: 'flex',
  flexShrink: 0,
  gap: tokens.space[8],
} satisfies CSSProperties

/** Pushes the channel button and ⋯ to the bar's end. */
const SPACER = { flex: '1 1 0%' } satisfies CSSProperties

/** The band's paint, for its cut-out to draw round itself (`play/bar.css`). */
const paintOf = (band: { style: { background: string; color: string } }): CSSProperties =>
  ({ ...BAR, '--su-strip': band.style.background, color: band.style.color }) as CSSProperties

export type PlayBarProps = {
  /** The Game's name, or solo the pilot's (`playTitle`). */
  title: string
  /** Where back goes: the Game's page, or (solo) the Play hub. */
  backHref?: string
  /** The place back goes to, its name beside the chevron: "Game", or "Play" (the hub). */
  backLabel?: string
  /** Play reaches the server: the ONLINE stamp shows. */
  live: boolean
  /** In a Game, how many seats are here (`hereCount`): the stamp reads "4 here". */
  here?: number | null
  /** Of how many seats: the stamp reads "3 of 4 here" (the Mediator's screen). */
  of?: number | null
  /** A stamp after the title naming the viewer's role: "Mediator". */
  stamp?: string
  /** The Scene conditions that are on, as one stamp ("Scene · Radiation Storm"); absent with none. */
  scene?: string | undefined
  /** The fight as a player reads it, "Round 2 · Pilots to act · Razor is up" (r8 A3); absent with none. */
  turn?: string | null
  /**
   * Why Play is read-only (`playReadOnly`): its stamp takes the ONLINE stamp's
   * place, so the bar says so wherever the screen is read-only.
   */
  readOnly?: PlayReadOnly | null
  /** The Situation switch: On foot / Boarded / Downtime (from `lg`; below it, pinned under the bar). */
  situation?: ReactNode
  /** A mark that jumps somewhere off screen ("New in the Feed", r4 B7), before the Stop Sign. */
  mark?: ReactNode
  /** The Stop Sign's button (`StopSignButton`), in a Game. */
  stop?: ReactNode
  /** The Discord channel button: where this screen's rolls post. */
  channel?: ReactNode
  /** The ⋯ menu. */
  menu?: ReactNode
  /** The phase's band (`PHASE_TONE`); the Cantina's pink by default. */
  tone?: ChapterTone
  /** The Stop Sign is up: the band wears the stop colour, whatever the phase. */
  paused?: boolean
  /**
   * A phone's band. One crumb line on the band (the
   * Game · the phase), then the controls' line with `title` (who
   * is playing: "Bonesaw in Mazona") on its cut-out. The ONLINE stamp and the
   * Situation switch are not drawn: the foot and ⋯ hold them.
   */
  line?: { game: string | null; phase: string }
}

export function PlayBar({
  title,
  backHref = '/campaigns/',
  backLabel = 'Play',
  live,
  here = null,
  of = null,
  stamp,
  scene,
  turn = null,
  readOnly = null,
  situation,
  mark,
  stop,
  channel,
  menu,
  tone = 'play',
  paused = false,
  line,
}: PlayBarProps) {
  const band = paused ? pausedBand() : phaseBand(tone)
  const presence = liveLabel(here, of)
  // The phone's one-line band, the title kept on its cut-out.
  if (line) {
    const lineTitle = callsignFirst(title)
    return (
      <header
        data-ground={band.ground}
        className="su-play-bar su-play-bar--line su-play-band"
        style={paintOf(band)}
      >
        <p className="su-play-bar__crumb">
          {line.game !== null && <span className="su-play-bar__crumb-game">{line.game}</span>}
          <span>
            {line.game !== null && ' · '}
            {line.phase}
            {turn !== null && ` · ${turn}`}
          </span>
        </p>
        <Button
          href={backHref}
          back
          surface="instrument"
          variant="ghost"
          size="compact"
          style={BACK}
        >
          {backLabel}
        </Button>
        {lineTitle === null ? (
          <h1 className={cn(NOTCH, TITLE_CAPS)} style={TITLE}>
            <span style={CLIPS}>{title}</span>
          </h1>
        ) : (
          <h1 className={cn(NOTCH, TITLE_CAPS)} style={{ ...TITLE, ...LINE_TITLE }}>
            <span style={KEEPS}>{lineTitle[0]}</span>
            <span style={GIVES_WAY}>{lineTitle[1]}</span>
          </h1>
        )}
        {readOnly !== null && (
          <Badge
            shape="stamp"
            size="compact"
            surface="inverse"
            className={STAMP}
            style={ONLINE}
            role="status"
            title={readOnly.says}
          >
            {readOnly.stamp}
          </Badge>
        )}
        <span style={SPACER} />
        {mark}
        {stop}
        {channel}
        {menu}
      </header>
    )
  }
  return (
    <header data-ground={band.ground} className="su-play-bar su-play-band" style={paintOf(band)}>
      <Button href={backHref} back surface="instrument" variant="ghost" size="compact" style={BACK}>
        {backLabel}
      </Button>
      <h1 className={cn(NOTCH, TITLE_CAPS)} style={TITLE}>
        <span style={CLIPS}>{title}</span>
      </h1>
      {stamp && (
        <Badge shape="stamp" size="compact" className={STAMP} style={ONLINE}>
          {stamp}
        </Badge>
      )}
      {readOnly !== null ? (
        <Badge
          shape="stamp"
          size="compact"
          surface="inverse"
          className={STAMP}
          style={ONLINE}
          role="status"
          title={readOnly.says}
        >
          {readOnly.stamp}
        </Badge>
      ) : (
        live &&
        presence !== null && (
          <Badge shape="stamp" size="compact" className={STAMP} style={ONLINE}>
            {presence}
          </Badge>
        )
      )}
      {situation && <div style={SLOT}>{situation}</div>}
      {turn !== null && (
        <Badge shape="stamp" size="compact" className={STAMP} style={ONLINE} role="status">
          {turn}
        </Badge>
      )}
      {/* A condition left on is never unseen (r4 A11). */}
      {scene && (
        <Badge shape="stamp" size="compact" surface="inverse" className={STAMP} style={ONLINE}>
          {scene}
        </Badge>
      )}
      <span style={SPACER} />
      {mark}
      {stop}
      {channel}
      {menu}
      <span className="su-play-bar__break" aria-hidden="true" />
    </header>
  )
}
