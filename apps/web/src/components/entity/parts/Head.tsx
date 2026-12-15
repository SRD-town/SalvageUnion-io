import type { CSSProperties, ElementType, ReactNode } from 'react'
import { cloneElement, isValidElement, useContext, useRef } from 'react'
import { cn } from '../../../lib/cn'
import { capsLabel } from '../../atoms/capsLabel'
import { WHOLE_ATTRIBUTE } from '../../atoms/chipFill'
import { ChipOverflowRow, MoreChip } from '../../atoms/chipOverflow'
import { useChipFill } from '../../atoms/useChipFill'
import { grainClass } from '../../referenceEntity/card/cardGrain'
import { RowDress, rowPaint } from '../rowDress'
import { Chips } from './Chips'
import type { ChipSet } from './chipSet'
import { KindLabel } from './KindLabel'
import type { Paint } from './paint'

/** The tier and the name: caps from the recipe, their extrabold weight the rule's. */
const NAME_CAPS = capsLabel({ weight: 'inherit' })

/*
 * The band's parts are `.su-entity-compact__*` classes (`styles/partials/entity-forms.css`), not
 * style objects: a listing repeats them on every row, so inline they were a
 * large share of each page (ADR-046, repeated elements). What varies by row
 * (the paint) stays inline.
 */

export type HeadProps = {
  title: string
  /**
   * What the name's place shows in place of the `title` text: a live sheet's
   * inline-edit field (a crew lead's name). `title` still names the head.
   */
  titleContent?: ReactNode
  /** Its card Peeks: the Peek shows the whole name, so no native tooltip opens beside it. */
  peeks?: boolean
  /** The entity's kind, for screen readers only (`KindLabel`): never a stamp (E9). */
  kind?: string
  titleAs?: ElementType
  paint: Paint
  /** An ability's tier numeral, at the left. */
  tier?: string
  /**
   * Draw the tier as a step's number chip: paper on an ink plate, butted
   * against the cut-out (`1 | FILL OUT YOUR STATS`), as a guide step's slab.
   */
  tierChip?: boolean
  /**
   * The entity's chip group (`Chips`, E17): right of the name, or under it.
   * Anything else a host passes is drawn by `Chips` as its marks (C2).
   */
  chips?: ReactNode
  /**
   * The entity's art (`Art`, E10): its own paper window at the band's left,
   * the band on all four sides of it, centred on the row: apart from the name's cut-out.
   */
  art?: ReactNode
  /** The mode's affordance: the "Selected" seal, a toggle's check. */
  affordance?: ReactNode
  /**
   * The host's actions (Use, Roll, Sheet, Assign, a dialog's ✕): inlined in
   * the chip group after the cost, its last slot (`chips-and-actions.md` C8),
   * before any "⋯" the strip already ends with. Never beside the strip.
   */
  controls?: ReactNode
  /** The labels (`CardLabels`): on the name's line, right after the name. */
  labels?: ReactNode
  /**
   * The name is never cut (hard rule R56): no "…", and the fill sends the
   * host's controls to the body's first row before the name would give way.
   */
  whole?: boolean
  /**
   * Where the chips that do not fit beside the name go (C2b): `body`, a
   * contentful rendering's, into its body's first row, drawn right under the
   * band; `more`, a header-only one's (a bodyless Compact), behind a +MORE chip
   * that ends the strip. The head never grows for them.
   */
  overflow?: 'body' | 'more'
  /**
   * A row of controls on the band above the name's line, the width of the
   * band: a dialog's search and filters (the SRD Explorer's), so they sit in
   * the head, as an index's sit on its chapter band.
   */
  top?: ReactNode
}

/**
 * HEAD — a Compact's band: the art (its own window, at the left), the tier (on the band), the name (it wraps, never
 * clipped) notched into the band's foot on a tab of the paper below, in ink
 * (ruleset, "Chapter band"), with its labels to its
 * right, the chip group (from the bottom right of the name's line, leftward,
 * on that line alone: ruleset §4.7's bottom-right fill; what does not fit goes
 * to the body's first row, or behind +MORE, C2b), the host's controls its last
 * slot, so nothing sits beside the strip (C8), and the mode's affordance, in
 * that order; the affordance stays on the band's right, centred on it, never
 * alone on a line. The band wears the
 * paint (`paintFor`): the tone or ink, grey when down.
 */
export function Head({
  title,
  titleContent,
  peeks = false,
  kind,
  titleAs: TitleTag = 'span',
  paint: tonePaint,
  tier,
  tierChip = false,
  chips: chipsProp,
  art,
  affordance,
  controls,
  labels,
  overflow = 'body',
  top,
  whole = false,
}: HeadProps) {
  // Under a titled strip a Compact is a row.
  const row = useContext(RowDress)
  const paint = row ? rowPaint(tonePaint) : tonePaint
  const chips = asStrip(chipsProp, controls, overflow === 'more')
  const overflowRow = !!chips && overflow === 'body'
  const headingRef = useRef<HTMLDivElement>(null)
  useChipFill(headingRef, !!chips)
  const tierNode = tier && (
    <span
      className={cn(
        'su-entity-compact__tier',
        NAME_CAPS,
        tierChip && 'su-entity-compact__tier--chip'
      )}
      data-handback=""
    >
      {tier}
    </span>
  )
  const titleNode = (
    <TitleTag
      className={cn(
        'su-entity-compact__title',
        whole && 'su-entity-compact__title--whole',
        NAME_CAPS
      )}
      // The app's heading face and print sizes hand the title its own back
      // (`styles/build/libHandback.css`, `print.css`).
      data-handback=""
      title={peeks ? undefined : title}
      // On the notch's paper the name is ink (the class's), whatever the band.
    >
      <span>{titleContent ?? title}</span>
      <KindLabel kind={kind} />
    </TitleTag>
  )
  // A cut-out head with chips keeps its labels (a type stamp: "Chassis
  // Ability") in the chip group, one right-floated group in one chip style,
  // never a stamp of its own beside the tab.
  const labelsWithChips = !!chips && !!labels
  const labelsNode = labels && <div className="su-entity-compact__labels">{labels}</div>
  const name = (
    <div
      className="su-entity-compact__name"
      data-fill-name=""
      {...(whole ? { [WHOLE_ATTRIBUTE]: '' } : {})}
    >
      <span className="su-entity-compact__notch">
        {titleNode}
        {/* The tab's hole (`entity-forms.css`): its own box, so the paint it
            draws round the tab neither scrolls the head nor holds the name's
            stretched link. After the name, so the chip fill's first-child
            walk still finds the name. */}
        {!row && <span className="su-entity-compact__hole" />}
      </span>
      {!labelsWithChips && labelsNode}
    </div>
  )
  const band = (
    <div
      className={cn('su-entity-compact__head', grainClass(paint.grain))}
      data-fill={paint.ink ? 'ink' : 'tone'}
      // The band is the frame: an ink band (a thing you do) declares its
      // ground once, and its stamps, chips and cost read it in CSS (chrome K1).
      data-ground={paint.ink ? 'ink' : undefined}
      data-row={row ? '' : undefined}
      data-grain={paint.grain}
      data-notch
      data-chip-overflow-owner={overflowRow ? '' : undefined}
      // The band's paint is its cut-out's to draw round itself
      // (`partials/cutout.css`): the tab is a hole that shows what the head
      // stands on, the Compact's paper body or the ground of a header-only one.
      // A row has no tab: it paints itself.
      style={
        row
          ? { backgroundColor: paint.background, color: paint.color }
          : ({ '--su-strip': paint.background, color: paint.color } as CSSProperties)
      }
    >
      {top && <div className="su-entity-compact__top">{top}</div>}
      <div className="su-entity-compact__line">
        {art}
        {tierNode}
        {chips ? (
          <div
            ref={headingRef}
            className="su-entity-compact__heading su-entity-compact__heading--cut"
            data-chip-fill=""
          >
            {name}
            {labelsWithChips ? (
              <div className="su-entity-compact__chip-group">
                {labelsNode}
                {chips}
              </div>
            ) : (
              chips
            )}
          </div>
        ) : (
          name
        )}
        {affordance}
      </div>
    </div>
  )
  if (!overflowRow) return band
  return (
    <>
      {band}
      <ChipOverflowRow />
    </>
  )
}

const NO_CHIPS: ChipSet = { durations: [], facts: [], tags: [] }

type ChipsProps = Parameters<typeof Chips>[0]

const none = (node: ReactNode) => node === undefined || node === null || node === false

/**
 * A head's chips as one `Chips` strip (C2): a strip passes through; any
 * other chip a host hands the head (a label-only `Stat`, a stamp) is drawn by
 * `Chips` as its marks, so every head strip names its classes. The host's
 * controls are the strip's last slot (C8): the menu lane, ahead
 * of a "⋯" already there, so nothing sits beside the strip; a header-only
 * head's +MORE ends it.
 */
function asStrip(chips: ReactNode, controls: ReactNode, more: boolean): ReactNode {
  if (none(chips) && none(controls)) return undefined
  const tail = more ? <MoreChip key="more" /> : undefined
  const last = (nodes: ReactNode[]) => {
    const drawn = nodes.filter((node) => !none(node))
    return drawn.length === 0 ? undefined : drawn.length === 1 ? drawn[0] : drawn
  }
  if (isValidElement<ChipsProps>(chips) && chips.type === Chips) {
    if (none(controls) && !tail) return chips
    const menu = chips.props.menu
    return cloneElement(chips, { menu: last([controls, menu, tail]) })
  }
  return (
    <Chips
      chips={NO_CHIPS}
      size="mini"
      marks={none(chips) ? undefined : chips}
      menu={last([controls, tail])}
    />
  )
}
