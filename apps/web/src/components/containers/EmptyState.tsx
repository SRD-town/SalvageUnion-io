import type { CSSProperties, ReactNode } from 'react'
import { borderWidth, color, font, fontSize, radius, space } from '../../design/tokens'
import { Badge } from '../atoms/Badge'
import { State } from './State'

type StampEmptyStateProps = {
  /** Default 'stamp' — the dashed, stamp-headlined empty slot. */
  variant?: 'stamp'
  /** The stamp headline (ruleset: "stamp voice"). */
  headline: string
  /** Explainer line under the headline. */
  body?: ReactNode
  /** A single rust action (usually a primary Button). */
  action?: ReactNode
  icon?: never
  /** The stamp variant prints on its own paper, where `wkMuted` clears AA. */
  bodyInk?: never
  className?: string
}

type QuietEmptyStateProps = {
  /**
   * 'quiet' — the muted app-chrome placeholder: centered, faint dashed frame,
   * decorative glyph, no stamp headline.
   */
  variant: 'quiet'
  headline?: never
  /** The muted message line. */
  body: ReactNode
  /** Decorative glyph above the message (e.g. an entity-tone lucide icon). */
  icon?: ReactNode
  /** CTA slot (usually a primary sm Button). */
  action?: ReactNode
  /**
   * The message's ink. The quiet frame has no ground of its own, so 'muted'
   * (default, `wkMuted`) holds AA only on paper and the workshop grounds.
   * 'inherit' prints it in the surrounding ink (`currentcolor`), for a quiet
   * state on a tinted ground such as the app's wizard step card, where `wkMuted`
   * measures 3.78:1 on pilot.
   */
  bodyInk?: 'muted' | 'inherit'
  className?: string
}

type InlineEmptyStateProps = {
  /**
   * 'inline' — one unframed muted line, for an empty list inside a section
   * that already frames it (a menu, a strip, a list under its heading): the
   * quiet variant's message without its frame, glyph or action.
   */
  variant: 'inline'
  headline?: never
  /** The muted message line. */
  body: ReactNode
  icon?: never
  action?: never
  /** As the quiet variant's: 'inherit' prints it in the surrounding ink. */
  bodyInk?: 'muted' | 'inherit'
  className?: string
}

type EmptyStateProps = StampEmptyStateProps | QuietEmptyStateProps | InlineEmptyStateProps

const FRAME = {
  display: 'flex',
  flexDirection: 'column',
  borderRadius: radius.card,
  borderStyle: 'dashed',
  borderWidth: borderWidth.chrome,
} satisfies CSSProperties

const QUIET = {
  ...FRAME,
  alignItems: 'center',
  justifyContent: 'center',
  gap: space[14],
  borderColor: color.wkFaint,
  padding: space[24],
  textAlign: 'center',
} satisfies CSSProperties

const STAMP = {
  ...FRAME,
  alignItems: 'flex-start',
  gap: space[12],
  borderColor: color.ink40,
  backgroundColor: color.paper,
  padding: space[16],
  textAlign: 'left',
} satisfies CSSProperties

const GLYPH = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
} satisfies CSSProperties

const BODY = {
  fontFamily: font.body,
  fontSize: fontSize.caption,
  color: color.wkMuted,
} satisfies CSSProperties

/** `bodyInk="inherit"`: the message takes the ground's ink. */
const BODY_INHERIT = { ...BODY, color: 'currentcolor' } satisfies CSSProperties

/**
 * EmptyState — the one empty state, its variant chosen by its place
 * (chrome K8), its copy "No <things> yet.":
 *
 * - 'stamp' (default), on a Page or a sheet section: a **dashed** off-white
 *   panel (`dashed = fillable`), a **Stamp** headline, an explainer and **one
 *   rust action**, left-aligned. An unfilled unit slot is one (`EmptyUnitSlot`).
 * - 'quiet', in app chrome (a dialog, a menu's panel, a screen's state): a
 *   1.5px dashed faint frame, centred muted message and CTA, an optional
 *   decorative glyph on top.
 * - 'inline', in a list that is already framed: the quiet message alone, one
 *   unframed line.
 *
 * 'stamp' and 'quiet' are the kit's `st-state` (`State`), in this look.
 *
 * A search that matched nothing says `NO_RESULTS` (`compositions/searchCopy`).
 */
export function EmptyState({
  variant = 'stamp',
  headline,
  body,
  icon,
  action,
  bodyInk = 'muted',
  className,
}: EmptyStateProps) {
  if (variant === 'inline') {
    return (
      <p className={className} style={bodyInk === 'inherit' ? BODY_INHERIT : BODY}>
        {body}
      </p>
    )
  }
  const quiet = variant === 'quiet'
  return (
    <State kind="empty" className={className} style={quiet ? QUIET : STAMP} actions={action}>
      {quiet ? (
        icon && (
          <span aria-hidden="true" style={GLYPH}>
            {icon}
          </span>
        )
      ) : (
        <Badge shape="stamp" size="mini">
          {headline}
        </Badge>
      )}
      {body && <p style={bodyInk === 'inherit' ? BODY_INHERIT : BODY}>{body}</p>}
    </State>
  )
}
