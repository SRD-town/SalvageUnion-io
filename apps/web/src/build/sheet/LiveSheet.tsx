/**
 * LiveSheet — the shared sheet shell (R11: one Live Sheet grammar).
 * One shell, three variants, "so the three screens cannot drift apart".
 *
 * The page starts with the chapter band: there is no back link and no bar
 * above it at rest. The sheet's controls — Read | Edit, "Make a copy", Share,
 * "⋯" — sit in the band's top-right corner; the type stamp sits right of the
 * name, and the phone's Pilot/Mech/Crawler switch below it.
 *
 * Condense: the top bar is sticky and takes no room at rest; when the hero
 * scrolls out of view (an IntersectionObserver threshold, not a scroll
 * interpolation) the bar fades in the entity name stamp + kind pill + live
 * MiniStat strip via a CSS transition, so the anchored bar keeps name +
 * at-a-glance readouts in view once the poster scrolls away. While hidden
 * this block is aria-hidden and pointer-events:none: strip, fade and aria
 * gating, all three.
 *
 * Stats are store-backed: the caller derives `strip` values from the same entity
 * record its hero trackers edit, so hero and strip stay in lockstep by
 * construction.
 */

import type { SheetKind } from 'game-domain/entityKinds'
import type { CSSProperties, ReactNode } from 'react'
import { createElement, useContext, useEffect, useState } from 'react'
import { StatMeanings, StripSlot } from '../../components/app'
import type { EntitySurfaceValue } from '../../components/index'
import {
  Button,
  ChapterBand,
  Chips,
  cn,
  EntitySurfaceProvider,
  HomebrewStamp,
  KindLabel,
  LinkedUnits,
  relation,
  Stat,
  Tag,
  Text,
  tokens,
} from '../../components/index'
import { buildSheetCopy } from '../../messages/build-sheet'
import type { BandStamp, PatternStamp } from './bandStamps.model'
import {
  BAR_END,
  BAR_HIDDEN,
  BAR_SHOWN,
  STRIP_HIDDEN,
  STRIP_SHOWN,
} from './liveSheetBarStyles.model'
import { usePrinting } from './printing.model'
import { RailActs } from './RailActs'
import { SheetBannerContext } from './readOnlyBanner.model'
import { SaveSign } from './SaveSign'
import { SheetBarStrip } from './SheetBarStrip'
import { SheetPages } from './SheetPages'
import { swapHere, useSheetEmbed } from './sheetEmbed.model'
import type { SheetTab } from './sheetTab.model'
import {
  SHEET_TABS,
  SheetLogContext,
  SheetOwnsPage,
  SheetTabContext,
  useSheetTabFromAddress,
} from './sheetTab.model'
import type { SheetBand } from './sheetViewProps.model'

/** The band's strip draws only the host's stamps: the unit's own chips are its body's. */
const NO_CHIPS = { durations: [], facts: [], tags: [] }

/** The pattern relation has one label (r6 E1), PATTERN: its name says "differs" once the loadout drifts. */
const patternName = (stamp: PatternStamp) =>
  stamp.changed ? buildSheetCopy('patternDiffers', { name: stamp.name }) : stamp.name

/** No links out to the Reference in a sheet's body (the surface's `referenceLinks`, E13). */
const NO_REFERENCE_LINK: Partial<EntitySurfaceValue> = { referenceLinks: false }

/** The sheets that share this shell (hard rule R11): a unit's, a built NPC's and an encounter's. */
type SheetVariant = SheetKind | 'npc' | 'encounter'

/** A unit that is out of play: its stamp ("Killed in Action") and what that means. */
type SheetUnitOut = { stamp: string; note: string }

/** Each sheet's kind, for its h1's screen-reader text (never a stamp, EDL E9). */
const KIND_LABEL: Record<SheetVariant, string> = {
  pilot: buildSheetCopy('kindPilotLabel'),
  mech: buildSheetCopy('kindMechLabel'),
  crawler: buildSheetCopy('kindCrawlerLabel'),
  npc: buildSheetCopy('kindNpcLabel'),
  encounter: buildSheetCopy('kindEncounterLabel'),
}

/** The chapter band each sheet wears: its own tone, and Denizens navy for an NPC and an encounter. */
const BAND_TONE = {
  pilot: 'pilot',
  mech: 'mech',
  crawler: 'crawler',
  npc: 'denizen',
  encounter: 'denizen',
} as const satisfies Record<SheetVariant, string>

export type LiveSheetSegment = {
  key: SheetVariant
  label: string
  /** The unit's own name: its Mini in the condensed bar. */
  name: string
  id?: string | undefined
  href: string
  /** The segment matching the sheet being viewed — rust fill, no nav. */
  active: boolean
}

export type LiveSheetStripItem = {
  /** Stable key (e.g. 'cargo'). */
  key: string
  label: string
  value: number
  max?: number
  /**
   * When false, this MiniStat hides below the sm breakpoint so the condensed
   * bar keeps only the priority readouts (Heat + SP
   * first; EP/Hold fold on phones). Defaults to true (always shown).
   */
  mobilePriority?: boolean
}

type LiveSheetProps = {
  variant: SheetVariant
  name: string
  /** A pilot's real name after the callsign, plain words on the title's baseline. */
  nameAside?: string
  /** Condensed-bar MiniStat readouts (values live, from the entity record). */
  strip?: LiveSheetStripItem[]
  /**
   * Mobile segmented Pilot/Mech/Crawler switch — rendered as a
   * full-width row of flex-1 sm btns under the name, the band's last line,
   * visible only below the sm breakpoint (the 390 endpoint). Provided by the
   * caller for wired compositions; omit to hide.
   */
  segments?: LiveSheetSegment[]
  /**
   * The sheet body. Workshop-Manual sheets fold their identity band into the
   * body's first region, so identity + vitals stay in one component with their
   * handlers — the shell has no separate hero slot.
   */
  renderBody: () => ReactNode
  /** The sheet's own actions (Share, "⋯"), after the band's controls. */
  actions?: ReactNode
  /** The chapter band's controls (Read | Edit, "Make a copy"), in its corner. */
  band?: SheetBand
  /**
   * What it is built as: a pilot's class, a mech's chassis, a crawler's type —
   * a `CLASS | Engineer` chip that opens and Peeks the entity it names, always
   * (ADR-066: a mech names its chassis even when its name is the chassis's).
   */
  kindDetail?: BandStamp
  /**
   * In Edit, the act that changes what the stamp names, in the strip's last
   * slot (r4 E17: a mech's Change Chassis is where its chassis is named).
   */
  kindAction?: ReactNode
  /** A mech's pattern (`PATTERN | Nimble Hauler`), linked to its page. */
  fromPattern?: PatternStamp | undefined
  /**
   * The body's first line, over its regions: a mech's drift from its pattern,
   * with what to do about it (r6 E2), in Read and Edit alike.
   */
  lead?: ReactNode
  /**
   * Where it came from, when not a blank build (R49): the
   * Starter Set (`seedRef`) is a STARTER SET chip, a saved pattern
   * (`sourcePattern`) the HOMEBREW stamp.
   */
  source?: 'starter' | 'homebrew' | undefined
  /**
   * The unit's rank chip (chips-and-actions C2: mark · rank · … · relation):
   * a crawler's `TL | 1`, ahead of what it is built as. The caller draws it,
   * with its stepper in Edit, so the band holds the one TL.
   */
  rank?: ReactNode
  /**
   * The unit is out (hard rule R11's one unit-out treatment): a pilot killed
   * in action, a destroyed mech, an NPC down. Its stamp rides the band right
   * of the name with what it is built as, and its consequence is the body's
   * first line; the sheet stays readable and writable, so a bookkeeping slip
   * can be undone.
   */
  out?: SheetUnitOut
  /**
   * A player-made thing that could pass for the book (a built NPC; ruleset
   * §3.9): the hatched band, its HOMEBREW stamp, and "Made by [maker]".
   */
  userMade?: { madeBy: string }
  /**
   * The name is a mech's pattern name, which the book prints in quotes: the
   * band's title and the condensed bar read “Mazona”. The PATTERN chip is the
   * `fromPattern` relation's alone: with no pattern to name there is no chip.
   */
  quoted?: boolean
  /** Its pages, Sheet · Story · Log, right of the name: a unit whose dash draws each one. */
  pages?: boolean
}

/** As tall as its content; `#root`'s column keeps the foot on the window's edge. */
const ROOT = { background: 'var(--color-wk-bg)' } satisfies CSSProperties

/** The phone switch row; its `display` (phones only) is `.su-sheet-live-segments`. */
const SEGMENTS = {
  gap: tokens.space[8],
  width: '100%',
} satisfies CSSProperties

const SEGMENT = { flex: '1 1 0%' } satisfies CSSProperties

const BODY_FRAME = { position: 'relative' } satisfies CSSProperties

/** The unit-out line sits over the body, a block's gap above its first region. */
const OUT_NOTE = {
  color: tokens.color.ink,
  fontFamily: tokens.font.body,
  fontSize: tokens.fontSize.body,
  margin: `0 0 ${tokens.space[16]}`,
} satisfies CSSProperties

/**
 * True while the shared sheet layout (`st-sheet`) shows its sticky bar: the
 * strip has scrolled away. The element reflects it as its `compact` attribute.
 */
function useCompact(sheet: HTMLElement | null): boolean {
  const [compact, setCompact] = useState(false)
  useEffect(() => {
    if (!sheet) return
    const read = () => setCompact(sheet.hasAttribute('compact'))
    read()
    const observer = new MutationObserver(read)
    observer.observe(sheet, { attributes: true, attributeFilter: ['compact'] })
    return () => observer.disconnect()
  }, [sheet])
  return compact
}

/** Loads `st-sheet` once, off the app's entry chunk (its Lit stays in its own). */
function useKitSheet(): void {
  useEffect(() => {
    void import('kithtown/ui/sheet').catch(() => undefined)
  }, [])
}

export function LiveSheet({
  variant,
  name,
  nameAside,
  strip = [],
  segments,
  renderBody,
  actions,
  band,
  kindDetail: stamp,
  kindAction,
  fromPattern,
  lead,
  source,
  rank,
  out,
  userMade,
  quoted = false,
  pages = false,
}: LiveSheetProps) {
  // The shared sheet layout (kithtown's st-sheet): the band, the strip as its
  // stats row (drawn there by `Strip`, a portal), the sticky bar and the body.
  useKitSheet()
  const [sheet, setSheet] = useState<HTMLElement | null>(null)
  const [stats, setStats] = useState<HTMLElement | null>(null)
  // The one sticky bar, at every width: the name and the vitals in brief.
  const condensed = useCompact(sheet)
  // Sheet · Story · Log; Log only where the viewer may write (`Sheet` gives it).
  const log = useContext(SheetLogContext)
  const { tab: asked, path } = useSheetTabFromAddress()
  const tabs = SHEET_TABS.filter((tab) => tab !== 'log' || log !== null)
  const embed = useSheetEmbed()
  const ownsPage = useContext(SheetOwnsPage)
  // Its pages: on a unit's own page each is an address; inside Play's (the
  // crewmate sheet, the sheet pane) Play owns the address, so they swap in place.
  const paged = pages && ownsPage && !embed
  const inPlace = pages && !paged
  const [picked, setPicked] = useState<SheetTab>('sheet')
  const want = paged ? asked : picked
  const tab: SheetTab = pages && tabs.includes(want) ? want : 'sheet'
  // Paper is always the Sheet page, whichever page Print was pressed on.
  const shown: SheetTab = usePrinting() ? 'sheet' : tab

  // A name the player already typed in quotes is not quoted twice.
  const bare = name.replace(/^["“”']+|["“”']+$/g, '')
  const title = quoted ? `“${bare === '' ? name : bare}”` : name
  const game = band?.game
  // Inside another screen (Play's sheet pane): no `<main>`, and the phone switch swaps there.
  const Root = embed ? 'div' : 'main'
  const banner = useContext(SheetBannerContext)

  return (
    // The page's one `<main>` landmark, on every surface that draws a sheet
    // (the live, public and Starter Set sheets): none of their routes wraps
    // one, and `Sheet`'s not-found state is itself a `<main>`, so the landmark
    // belongs here rather than around `Sheet`.
    <Root
      className={cn(`su-sheet--${variant}`, 'su-page-gutters')}
      style={ROOT}
      data-variant={variant}
    >
      {/* Top bar — a labelled section, not a <header>: outside a <main> a
          header is a banner landmark, a second one beside the Union bar. It
          carries `data-print="hide"`, the print stylesheet's chrome rule.
          At rest it is not there: the page starts with the chapter band, whose
          corner holds the sheet's controls. Its anchor is sticky with no
          height, so scrolling past the band fades the bar in over the page —
          seamed (rule + drop shadow), with the condensed name + vitals —
          without moving anything under it.

          `layer.sticky`, above the entity cards' control rails (a local z 3):
          those rails ride their card's top edge and were sliding OVER the
          sticky bar as they scrolled under it.

          Its ground is the page's own workshop ground, not a tone wash: a 10%
          mech or pilot tone over paper made a pale blue-grey or pink bar that
          sat off the closed palette (ruleset §4.1). The entity's tone stays in
          the hero below. */}
      {createElement(
        'st-sheet',
        { ref: setSheet, class: 'su-kit-sheet' },
        <section
          slot="bar"
          aria-label={buildSheetCopy('sheetControls')}
          aria-hidden={!condensed}
          data-print="hide"
          className="su-sheet-gutter su-sheet-bar"
          style={condensed ? BAR_SHOWN : BAR_HIDDEN}
        >
          {/* Condensed identity + live MiniStat strip. At rest this is hidden —
            the entity name lives once, in the poster hero below. Once the
            hero scrolls out of view it fades in the name stamp + kind pill +
            at-a-glance readouts so the anchored bar keeps them in view. */}
          <div
            data-sheet-strip=""
            aria-hidden={!condensed}
            style={condensed ? STRIP_SHOWN : STRIP_HIDDEN}
          >
            {/* The contents mount only while condensed: an invisible copy of
              the name ahead of the hero h1 was the first match for a text
              query, and a hidden duplicate is noise to every reader. */}
            {condensed && (
              <SheetBarStrip
                title={title}
                nameAside={nameAside}
                kind={stamp ? `${KIND_LABEL[variant]} · ${stamp.name}` : KIND_LABEL[variant]}
                items={strip}
              />
            )}
          </div>

          {/* Each LINKED UNIT as its header-only Mini, never a chip (C11), on
            the right beside the sheet actions: a
            hop straight to that pilot / mech / crawler, not a jump link to a
            section at the foot of the page. They ride the condensed state with
            the name and vitals: at rest the
            linked units are on screen in their own section, so the bar has
            nothing to add.

            `segments` already carries the wired set (it drives the mobile
            switcher below); the active one is this sheet, so it is skipped. */}
          <div className="su-sheet-bar__end" style={BAR_END}>
            {/* The band's acts, compact, at the end. */}
            {condensed && (band?.actions || actions) && (
              <div className="su-sheet-bar__acts">
                {band?.actions}
                {actions}
              </div>
            )}
          </div>
          {/* Its own row on a phone, under the name and the acts, so the bar
              never clips it (r6 E10); beside the acts from `sm`. */}
          {condensed && segments?.some((segment) => !segment.active) && (
            <div className="su-sheet-bar__linked">
              <LinkedUnits
                linked={segments
                  .filter((segment) => !segment.active)
                  .map((segment) => ({
                    key: segment.key,
                    kind: segment.key,
                    name: segment.name,
                    href: segment.href,
                  }))}
              />
            </div>
          )}
        </section>,

        <div slot="head" className="su-sheet-head su-page-gutters">
          <ChapterBand
            tone={BAND_TONE[variant]}
            userMade={userMade !== undefined}
            asideAt="notch"
            corner={
              band?.actions || actions ? (
                // The acts ride the area rail.
                <RailActs>
                  {/* Quiet unless one of the sheet's own saves is slow (K18). */}
                  {actions && <SaveSign />}
                  {band?.actions}
                  {actions}
                </RailActs>
              ) : undefined
            }
            aside={
              <>
                {/* One `Chips` strip (C2), each stamp in its class's lane: the
                marks, the rank, what it is built as and who made it (the
                relations), then the unit-out state. Nothing to stamp, none. */}
                <Chips
                  className="su-entity-stamps su-sheet-band-stamps"
                  size="compact"
                  chips={NO_CHIPS}
                  marks={
                    <>
                      {(userMade || source === 'homebrew') && <HomebrewStamp size="full" />}
                      {source === 'starter' && <Stat label={buildSheetCopy('starterKit')} />}
                    </>
                  }
                  nodes={{
                    rank,
                    // The strip's last slot (C8): chips never part for a control.
                    menu: kindAction,
                    relation: (
                      <>
                        {stamp &&
                          (stamp.entityRef ? (
                            <Tag
                              tag={relation('stamp', stamp.label, stamp.entityRef.name, {
                                ref: stamp.entityRef,
                              })}
                              linkable
                              wrap
                            />
                          ) : (
                            <Stat label={stamp.label} value={stamp.name} wrap />
                          ))}
                        {fromPattern &&
                          (fromPattern.href || fromPattern.page ? (
                            <Tag
                              tag={relation(
                                'pattern',
                                buildSheetCopy('pattern'),
                                patternName(fromPattern),
                                {
                                  href: fromPattern.href,
                                  page: fromPattern.page,
                                }
                              )}
                              linkable
                              wrap
                            />
                          ) : (
                            <Stat
                              label={buildSheetCopy('pattern')}
                              value={patternName(fromPattern)}
                              wrap
                            />
                          ))}
                        {/* What differs is the body's first line, with what to do about it (r6 E2). */}
                        {userMade && (
                          <Stat label={buildSheetCopy('madeBy')} value={userMade.madeBy} wrap />
                        )}
                        {game && (
                          <Tag
                            tag={relation('game', buildSheetCopy('game'), game.name, game)}
                            linkable
                            wrap
                          />
                        )}
                      </>
                    ),
                  }}
                  state={out && <Stat label={out.stamp} state="critical" wrap />}
                />
                {/* Inside Play the cockpit owns the address: its pages swap in place. */}
                {(paged || inPlace) && (
                  <SheetPages
                    tabs={tabs}
                    here={tab}
                    path={path}
                    {...(inPlace ? { pick: setPicked } : {})}
                  />
                )}
                {band?.doorNote && <Text variant="note">{band.doorNote}</Text>}
                {/* The phone's segmented Pilot/Mech/Crawler switch, full width
                under the name so it stays thumb-reachable. The active segment
                is the sheet being viewed (an ink plate, never rust: a
                here-state is ink); the others navigate to their wired
                counterpart's sheet. */}
                {segments && segments.length > 1 && (
                  <nav
                    aria-label={buildSheetCopy('assignedSheets')}
                    className="su-sheet-live-segments"
                    // Its copy works as it does (links; the here-state is inert),
                    // so where it leaves the name too little it takes the page's
                    // first row, under the name (`chipFill.ts`).
                    data-fill-copy=""
                    style={SEGMENTS}
                  >
                    {segments.map((segment) =>
                      segment.active ? (
                        // The sheet you are on: marked, and no link (there is
                        // nowhere to go); an ink plate, as a here-state is ink.
                        <Button
                          key={segment.key}
                          aria-current="page"
                          variant="ink"
                          size="compact"
                          className="su-page-action"
                          style={SEGMENT}
                        >
                          {segment.label}
                        </Button>
                      ) : (
                        <Button
                          key={segment.key}
                          {...(swapHere(embed, segment.key, segment.id) ?? { href: segment.href })}
                          size="compact"
                          className="su-page-action"
                          style={SEGMENT}
                        >
                          {segment.label}
                        </Button>
                      )
                    )}
                  </nav>
                )}
              </>
            }
          >
            {title}
            {/* "Stumpy · Mara Voss", to the eye and to a screen reader alike (r6 E20). */}
            {nameAside && (
              <>
                {' '}
                <span className="su-title-aka">
                  {buildSheetCopy('titleAka', { name: nameAside })}
                </span>
              </>
            )}
            {/* The kind is never stamped (EDL E9): the h1 says it to screen readers. */}
            <KindLabel kind={KIND_LABEL[variant]} />
          </ChapterBand>
        </div>,

        // A public sheet's read-only banner, under the band at every width (r7 G1),
        // then the strip, which `Strip` draws here.
        <div slot="stats" className="su-sheet-stats">
          {banner}
          <div ref={setStats} className="su-sheet-stats__strip" />
        </div>,

        // Body slabs. The body owns the hero, so it takes the hero's top padding.
        <div style={BODY_FRAME}>
          <div className="su-sheet-live-body">
            {/* A sheet is a play surface you read down, not an index you
              navigate out of: its cards' feet link no books (`referenceLinks`). */}
            <EntitySurfaceProvider value={NO_REFERENCE_LINK}>
              {out && (
                // A state the sheet is in, not an error: a polite status (chrome K8).
                <p role="status" style={OUT_NOTE}>
                  {out.note}
                </p>
              )}
              {lead}
              {/* A stat's label opens what the number means (r4 E21). */}
              <StatMeanings>
                <StripSlot.Provider value={stats}>
                  <SheetTabContext.Provider value={shown}>
                    {/* Once the stats row is there, so the strip mounts in it once. */}
                    {stats && (shown === 'log' ? log : renderBody())}
                  </SheetTabContext.Provider>
                </StripSlot.Provider>
              </StatMeanings>
            </EntitySurfaceProvider>
          </div>
        </div>
      )}
    </Root>
  )
}
