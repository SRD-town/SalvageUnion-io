/**
 * PlayFrame — every Play screen's one layout (play.md §2, ADR-063): the Play
 * bar on top, the screen's panes under it, phone first. It never scrolls as
 * a page: its host fills the window below its own top, and a pane scrolls
 * inside itself.
 *
 *  - **Below `lg`** (64rem, container queries on `.su-play-root`): one pane
 *    at a time under the pinned row (the live vitals and the Situation
 *    switch), and the tabs along the foot at thumb height, in the order the
 *    screen gives them. Closed panes stay mounted, `hidden`, so a
 *    half-typed Find, an open filter or a resolve in hand survives a switch.
 *    A toast stands above the tab row, one at a time (`holdPlayToasts`, r6
 *    A3), never over the bar, the table's strip or the first action; a
 *    search that holds them at the top puts them under the head
 *    (`useToastsUnderHead`). Table mode's `focus` takes the panes' place, the panes kept under it;
 *    a `sheet` (play.md §18) takes the open pane's, the tabs kept under it.
 *  - **From `lg`**: the kit's live dashboard layout (`st-live`, the one every
 *    Kith.town site shares): the centre panes are the wide main area, the
 *    start panes the column to its right (the player's Units; the Mediator's
 *    table), and the end panes the row of cells under both (Crew, Rolls, Feed,
 *    Rules; Rolls, Propose, Plan, Rules), then the foot. A `sheet` stands in
 *    the main area, its panes kept mounted under it.
 *
 * Under the bar stands the table's strip (r6 A1, `tableStripSlot.model.ts`): the
 * root's `TableNotices` draws a Game's notices there at one height, so a
 * notice arriving or leaving never moves the panes.
 *
 * A screen with a long way to its panes gives `jumps` (r4 D6, the Mediator's):
 * skip links ahead of the bar, off screen until focused, each opening its
 * pane (its tab below `lg`) and moving focus into it, onto its `first` where
 * it names one (a heading takes focus by script; r6 B11: Mediate's are four,
 * whatever the fight, and Opposition's units are its own heading's list).
 *
 * The arrangement is the kit's: `st-live` lays out its regions, opens the
 * open pane's region below `lg`, sizes itself to the window below its top
 * and keeps the screen awake in table mode. SU keeps its own tab row (the
 * kit's `tabs` slot), its own panes and their look (`styles/play/frame.css`
 * styles the kit's parts). `wide` (`usePlayWide`,
 * the same rung) decides only what a reader is told, so crossing it re-lays
 * the panes without remounting them: a pane is a column's region from `lg`,
 * a tab's panel below it. The screen reads `wide` once and hands it here and
 * to its bar, which holds the Situation switch from `lg`.
 *
 * ## Nesting (the Nested Frames Audit)
 *
 * The frame is level 0. A pane is a plain region on it, not a frame: its
 * heading is a Slab, never a `TitledBox`, so what a pane lists — Compacts,
 * Cards, a unit's `TitledBox` — stays at level 1, and anything inside one of
 * those is a Mini (level 2).
 *
 * The screen is a page like the sheets: the page ground, the Play bar and
 * foot in the Cantina's band, and each pane on paper. Its ground is flat, its
 * brand-colour bands speckled as the sheet's (ruleset §1.3, §3.5.1; R10):
 * the frame sets the texture once for every entity form inside.
 *
 * Play's stylesheet bundle (`styles/play/play.css`) rides in with this
 * module, so the Play route's chunk is where it belongs. The host is the
 * page's one `<main>` landmark: no Play route wraps one (`__root.tsx` leaves
 * it to each route), and everything on a Play screen, the bar included, is
 * the screen's content.
 */

import '../styles/play/play.css'
import 'kithtown/ui/live'
import type { CSSProperties, ReactNode } from 'react'
import { createElement, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { SkipLink, Tab, TabList, Tabs } from '../components/app'
import {
  capsLabel,
  cn,
  EntitySurfaceProvider,
  holdPlayToasts,
  SlabLookProvider,
  tokens,
} from '../components/index'
import { playCopy } from '../messages/play'
import { afterKit } from './afterKit.model'
import type { PaneSpec, PlayColumn } from './playPanes.model'
import { NOTICES_RESIZED } from './tableNotices.model'
import { setTableStripSlot } from './tableStripSlot.model'

/**
 * Play's brand-colour grounds wear the speckle as the sheet's do (ruleset
 * §3.5.1, R10): set once, for every form inside. The page ground, the paper
 * panes, buttons and fields stay clean, since only a band (the Play bar, a
 * head, a unit box's band) carries it.
 */
const SPECKLED = { texture: true } as const

/** Off screen until focused (`foundation.css`), as the shell's own skip link. */
const SKIP_LINK = cn('su-skip-link', capsLabel())

/** The Tabs root: the dashboard fills it. */
const ROOT = { height: '100%' } satisfies CSSProperties

/** The tab row at the foot: the tabs share it, each a thumb's width. */
const TAB_LIST = {
  borderTop: `${tokens.borderWidth.chrome} solid var(--color-ink)`,
  flexWrap: 'nowrap',
  gap: 0,
} satisfies CSSProperties

/**
 * A tab: an equal share of the row, its label whole (C5, hard rule
 * K10). A label too long for its share widens its tab (no `minWidth: 0`) or
 * wraps between its words, never "…". The Compact Size, the Size of the
 * Play bar's buttons and the pinned switch that share the screen with it
 * (§4.7).
 */
const TAB = {
  border: 0,
  borderRadius: 0,
  flex: '1 1 0%',
  minHeight: tokens.size.compact,
  padding: `0 ${tokens.space[4]}`,
  whiteSpace: 'normal',
} satisfies CSSProperties

/** A pane and what it holds. */
export type PlayPane<Value extends string> = PaneSpec<Value> & { node: ReactNode }

type PlayFrameProps<Value extends string> = {
  /** From `lg` (`usePlayWide`), read once by the screen. */
  wide: boolean
  /** The Play bar (`PlayBar`). */
  bar: ReactNode
  /** Below `lg`, pinned above every pane: the live vitals and the Situation switch. */
  pinned?: ReactNode
  /** The panes, in reading order: each column's from the start. */
  panes: readonly PlayPane<Value>[]
  /** The tabs' order below `lg`, when it is not the reading order. */
  tabs?: readonly Value[]
  /** Names for the three columns' regions from `lg`, in order: "Units", "Actions", … */
  labels: readonly [string, string, string]
  /** The open pane below `lg`. */
  tab: Value
  onTab: (tab: Value) => void
  /** Below `lg`, table mode's screen, shown in the panes' place while set. */
  focus?: ReactNode
  /** A unit's sheet on the screen (play.md §18): the centre column from `lg`, the open pane's place below it. */
  sheet?: ReactNode
  /** The foot (`PlayFoot`), from `lg`. */
  foot: ReactNode
  /**
   * The screen's first Tab stop (WCAG 2.4.1, r4 A3): a skip link that opens
   * `pane` and puts the keyboard on its first `first`, else on the pane.
   */
  skip?: { pane: Value; label: string; first: string }
  /** Skip links ahead of the bar: each opens its pane and moves focus into it. */
  jumps?: readonly { pane: Value; label: string; first?: string }[]
}

export function PlayFrame<Value extends string>({
  wide,
  bar,
  pinned,
  panes,
  tabs,
  labels,
  tab,
  onTab,
  focus,
  sheet,
  foot,
  skip,
  jumps,
}: PlayFrameProps<Value>) {
  const id = useId()
  // A skip link was pressed: focus its pane once it is showing.
  const [jump, setJump] = useState<{ pane: Value; first?: string | undefined } | null>(null)
  const hostRef = useRef<HTMLElement>(null)
  useFrameFit(hostRef)
  // One toast at a time, never over the strip or the first action (r6 A3):
  // bottom left from `lg`, above the tab row below it (`--su-foot-clear`).
  useEffect(() => holdPlayToasts(), [])
  useToastsUnderHead(hostRef, !wide)
  const focused = !wide && focus !== undefined && focus !== null
  const sheetOn = !focused && sheet !== undefined && sheet !== null
  const tabbed = tabs ? tabs.flatMap((value) => panes.filter((p) => p.value === value)) : panes
  const open = panes.some((p) => p.value === tab) ? tab : tabbed[0]?.value
  const tabId = (value: string) => `${id}-tab-${value}`
  const paneId = (value: string) => `${id}-pane-${value}`
  useSheetKeepsItsScroll(hostRef, sheetOn)
  // Below `lg` a pane scrolls itself, and a hidden one forgets where it was:
  // each tab keeps its own (r6 A10), table mode and a sheet between included.
  const scrolled = useRef(new Map<string, number>())
  useLayoutEffect(() => {
    if (wide || focused || sheetOn || open === undefined) return
    const shown = document.getElementById(`${id}-pane-${open}`)
    const top = scrolled.current.get(open)
    if (shown === null || top === undefined) return
    shown.scrollTop = top
    // Again once the kit has opened the pane's region: shut, it takes no scroll.
    afterKit(shown, () => {
      shown.scrollTop = top
    })
  }, [open, wide, focused, sheetOn, id])
  useEffect(() => {
    if (jump === null) return
    const pane = document.getElementById(`${id}-pane-${jump.pane}`)
    const first = jump.first ? pane?.querySelector<HTMLElement>(jump.first) : null
    // A heading named as `first` takes focus by script alone (r6 B11).
    if (first && first.tabIndex < 0 && !first.hasAttribute('tabindex')) {
      first.setAttribute('tabindex', '-1')
    }
    // Once the kit has shown the pane: a hidden one takes no focus.
    afterKit(hostRef.current, () => (first ?? pane)?.focus())
    setJump(null)
  }, [jump, id])

  const pane = (p: PlayPane<Value>, region: string | null) => (
    // From `lg` a start or centre pane is its column's named region; below
    // it, a tab's panel.
    <section
      key={p.value}
      id={paneId(p.value)}
      className="su-play-pane"
      data-column={p.column}
      data-dock={p.dock ? '' : undefined}
      hidden={wide ? sheetOn && p.column === 'centre' : focused || sheetOn || p.value !== open}
      role={wide ? undefined : 'tabpanel'}
      aria-label={wide ? (region ?? undefined) : undefined}
      aria-labelledby={wide ? undefined : tabId(p.value)}
      // A skip link's target: focusable by script alone.
      tabIndex={skip?.pane === p.value || jumps?.some((j) => j.pane === p.value) ? -1 : undefined}
      // The kit's pane: below `lg` its region opens with it.
      data-live-tab={p.label}
      data-live-name={p.value}
      onScroll={(event) => {
        if (!event.currentTarget.hidden)
          scrolled.current.set(p.value, event.currentTarget.scrollTop)
      }}
    >
      {p.node}
    </section>
  )
  const inColumn = (column: PlayColumn) => panes.filter((p) => p.column === column)
  // The skip link opens its pane first; the focus follows once it is shown.
  const [skipped, setSkipped] = useState(0)
  const skipTo = skip ? `${id}-pane-${skip.pane}` : null
  const skipFirst = skip?.first
  useEffect(() => {
    if (skipped === 0 || skipTo === null) return
    const target = document.getElementById(skipTo)
    const first = skipFirst ? target?.querySelector<HTMLElement>(skipFirst) : null
    afterKit(hostRef.current, () => (first ?? target)?.focus())
  }, [skipped, skipTo, skipFirst])

  return (
    // Play keeps the section stamp it was approved with.
    <SlabLookProvider value="stamp">
      <EntitySurfaceProvider value={SPECKLED}>
        <main className="su-play-root">
          {skip && (
            <a
              href={`#${paneId(skip.pane)}`}
              className={SKIP_LINK}
              onClick={(event) => {
                event.preventDefault()
                onTab(skip.pane)
                setSkipped((n) => n + 1)
              }}
            >
              {skip.label}
            </a>
          )}
          <Tabs value={open ?? tab} onValueChange={onTab} style={ROOT}>
            {createElement(
              'st-live',
              {
                ref: hostRef,
                class: 'su-play-frame',
                // The open pane below `lg` (a sheet stands in the main area).
                open: sheetOn ? 'main' : open,
                mode: focused ? 'table' : 'play',
              },
              <div slot="bar" className="su-play-frame__bar">
                {jumps && jumps.length > 0 ? (
                  <nav aria-label={playCopy('jumpTo')}>
                    {jumps.map((j) => (
                      <SkipLink
                        key={j.label}
                        // A jump with an id of its own points there (r7 C8: Feed is not the Table).
                        to={
                          /^#[\w-]+$/.test(j.first ?? '')
                            ? (j.first ?? '').slice(1)
                            : paneId(j.pane)
                        }
                        onFollow={() => {
                          onTab(j.pane)
                          setJump({ pane: j.pane, first: j.first })
                        }}
                      >
                        {playCopy('skipTo', { name: j.label })}
                      </SkipLink>
                    ))}
                  </nav>
                ) : null}
                {bar}
                {/* The table's strip, drawn here by the root's notices (r6 A1). */}
                <div className="su-play-frame__strip" ref={setTableStripSlot} />
              </div>,
              !wide && pinned ? (
                <div slot="pinned" className="su-play-frame__pinned">
                  {pinned}
                </div>
              ) : null,
              focused ? (
                <div slot="focus" className="su-play-pane su-play-frame__focus">
                  {focus}
                </div>
              ) : null,
              <div className="su-play-frame__main" data-st-live-wrap="">
                {inColumn('centre').map((p) => pane(p, labels[1]))}
                {sheetOn ? (
                  <section
                    className="su-play-pane su-play-sheet"
                    data-column="centre"
                    aria-label={playCopy('sheet')}
                  >
                    {sheet}
                  </section>
                ) : null}
              </div>,
              <div slot="side" className="su-play-frame__side" data-st-live-wrap="">
                {inColumn('start').map((p) => pane(p, labels[0]))}
              </div>,
              <section
                slot="bottom"
                className="su-play-frame__end"
                data-st-live-cells=""
                data-st-live-wrap=""
                aria-label={wide ? labels[2] : undefined}
              >
                {inColumn('end').map((p) => pane(p, null))}
              </section>,
              wide ? (
                <div slot="foot" className="su-play-frame__foot">
                  {foot}
                </div>
              ) : null,
              // SU's own tab row, at every width, so the kit never draws its own
              // (from `lg` the kit hides this row; nothing is in it then).
              <div slot="tabs" className="su-play-frame__tabs" hidden={wide || focused}>
                {wide ? null : (
                  <TabList label={playCopy('play')} style={TAB_LIST}>
                    {tabbed.map((p) => (
                      <Tab
                        key={p.value}
                        value={p.value}
                        id={tabId(p.value)}
                        controls={paneId(p.value)}
                        style={TAB}
                      >
                        {p.label}
                        {/* A pending item marks its tab. */}
                        {p.dot ? (
                          <span
                            className="su-play-tab-dot"
                            role="img"
                            aria-label={playCopy('somethingIsWaiting')}
                          />
                        ) : null}
                      </Tab>
                    ))}
                  </TabList>
                )}
              </div>
            )}
          </Tabs>
        </main>
      </EntitySurfaceProvider>
    </SlabLookProvider>
  )
}

/** Where a held toast starts, on the document: the foot of the frame's head (`atoms-leaves.css`). */
const HEAD_BOTTOM = '--su-toast-head'

/** The frame's head rows, either of which ends it. */
const HEAD_ROWS = ['.su-play-frame__bar', '.su-play-frame__pinned'].join()

/**
 * Publishes where the frame's head ends (the pinned row, else the bar) while
 * `on`, so a toast held at the top stands under it: never over ‹ Sheet, Stop
 * or a pinned vital's − / + (r3 H2).
 */
function useToastsUnderHead(hostRef: { current: HTMLElement | null }, on: boolean): void {
  useEffect(() => {
    const host = hostRef.current
    if (!on || !host) return
    const root = document.documentElement
    const publish = () => {
      const head =
        host.querySelector('.su-play-frame__pinned') ?? host.querySelector('.su-play-frame__bar')
      if (head === null) return
      root.style.setProperty(HEAD_BOTTOM, `${Math.max(0, head.getBoundingClientRect().bottom)}px`)
    }
    publish()
    window.addEventListener('resize', publish)
    window.addEventListener(NOTICES_RESIZED, publish)
    // The bar's line wrapping, the pinned row arriving or leaving (table mode).
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(publish)
    ro?.observe(host)
    for (const part of host.querySelectorAll(HEAD_ROWS)) ro?.observe(part)
    return () => {
      window.removeEventListener('resize', publish)
      window.removeEventListener(NOTICES_RESIZED, publish)
      ro?.disconnect()
      root.style.removeProperty(HEAD_BOTTOM)
    }
  })
}

type LiveHost = HTMLElement & { refit?: () => void }

/** Below this the kit takes a whole window (`st-live`'s floor), which SU's locked page would clip. */
const KIT_FLOOR = 320

/**
 * The dashboard fills the window below its top. The table's notices above it
 * say when they change (one leaving shrinks nothing the kit watches), and the
 * dashboard fits itself again (`st-live`'s `refit`). In a window too short for
 * the kit's floor, SU names the height itself, so the tab row stays on screen.
 */
function useFrameFit(hostRef: { current: HTMLElement | null }): void {
  useEffect(() => {
    const fit = () => {
      const host = hostRef.current as LiveHost | null
      if (!host) return
      // The top on the page, as the kit measures it, so a scrolled page never reads as taller.
      const top = host.getBoundingClientRect().top + window.scrollY
      const room = Math.max(0, window.innerHeight - top)
      if (room < KIT_FLOOR) host.style.setProperty('--st-live-height', `${room}px`)
      else host.style.removeProperty('--st-live-height')
      host.refit?.()
    }
    fit()
    window.addEventListener('resize', fit)
    window.addEventListener(NOTICES_RESIZED, fit)
    // A banner arriving above the frame (offline, an update) moves its top.
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit)
    ro?.observe(document.body)
    return () => {
      window.removeEventListener('resize', fit)
      window.removeEventListener(NOTICES_RESIZED, fit)
      ro?.disconnect()
    }
  }, [hostRef])
}

/**
 * A unit's sheet and the centre panes share the kit's main area, one
 * scroller: each keeps its own place there, as two panes would.
 */
function useSheetKeepsItsScroll(hostRef: { current: HTMLElement | null }, sheetOn: boolean): void {
  const kept = useRef({ panes: 0, sheet: 0 })
  const showing = useRef<'panes' | 'sheet'>(sheetOn ? 'sheet' : 'panes')
  useEffect(() => {
    let scroller: HTMLElement | null = null
    const note = () => {
      if (scroller) kept.current[showing.current] = scroller.scrollTop
    }
    let gone = false
    // Once the kit has drawn its regions (on a first mount they may not be there yet).
    afterKit(hostRef.current, () => {
      if (gone) return
      scroller = kitMain(hostRef.current)
      scroller?.addEventListener('scroll', note, { passive: true })
    })
    return () => {
      gone = true
      scroller?.removeEventListener('scroll', note)
    }
  }, [hostRef])
  useLayoutEffect(() => {
    const now = sheetOn ? 'sheet' : 'panes'
    if (showing.current === now) return
    showing.current = now
    const scroller = kitMain(hostRef.current)
    // The sheet opens at its top each time; the panes come back where they were.
    if (now === 'sheet') kept.current.sheet = 0
    const place = () => {
      if (scroller) scroller.scrollTop = kept.current[now]
    }
    place()
    // Below `lg` the kit puts back the scroll it kept for the tab it opens; the sheet's own wins.
    afterKit(hostRef.current, place)
  }, [sheetOn, hostRef])
}

/** The kit's main area, the one scroller the centre panes and a sheet share. */
function kitMain(host: HTMLElement | null): HTMLElement | null {
  return host?.shadowRoot?.querySelector<HTMLElement>("[part='main']") ?? null
}
