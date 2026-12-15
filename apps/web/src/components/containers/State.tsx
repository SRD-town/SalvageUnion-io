import type { CSSProperties, ReactNode } from 'react'
import { createElement, useEffect } from 'react'

type StateProps = {
  /** What the state is (`st-state`'s kind): it names the page's case to the kit. */
  kind: 'empty' | 'not-found' | 'offline' | 'sign-in-unavailable'
  /** The state's words and anything under them, in this site's own markup. */
  children: ReactNode
  /** Its one row of ways on (links or buttons), after the words. */
  actions?: ReactNode
  /** The row's own class, where it lays the row out itself (`.su-offline__exits`). */
  actionsClassName?: string
  className?: string
  style?: CSSProperties
}

/** The actions row, laid out by its parent where it has no class of its own. */
const CONTENTS = { display: 'contents' } satisfies CSSProperties

/**
 * kithtown/ui's `st-state` in this site's look: the page's or panel's state
 * (nothing yet, not found, offline, sign-in unavailable) as the kit's
 * element, titled and worded by the site. Its heading and message are left
 * empty, since the site titles the state itself (a page band over it, a
 * stamp in it) and writes its own words as the children; the actions go in
 * the element's `actions` slot. `.su-state` (`styles/shared.css`) undoes the
 * kit's centred defaults, so the element is laid out by the classes and
 * style given here, exactly as the frame it replaces was.
 *
 * Its script loads after the page (as `Segmented`'s does): before it does,
 * or on a page that never loads it, the element is its children, which look
 * the same.
 */
export function State({ kind, children, actions, actionsClassName, className, style }: StateProps) {
  useEffect(() => {
    import('kithtown/ui/state').catch(() => undefined)
  }, [])

  return createElement(
    'st-state',
    {
      kind,
      heading: '',
      message: '',
      className: className ? `su-state ${className}` : 'su-state',
      style,
    },
    children,
    actions ? (
      <div
        slot="actions"
        className={actionsClassName}
        style={actionsClassName ? undefined : CONTENTS}
      >
        {actions}
      </div>
    ) : null
  )
}
