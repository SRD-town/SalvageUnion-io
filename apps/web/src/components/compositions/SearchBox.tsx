import type { CSSProperties, MouseEventHandler, ReactNode, Ref } from 'react'
import { createElement, useEffect, useImperativeHandle, useRef } from 'react'

type SearchBoxProps = {
  /** The field and its list, as this site draws them. */
  children: ReactNode
  /** Enter on a highlighted row (or the list's only row): open the result at `index`. */
  onPick: (index: number) => void
  /**
   * Enter that picks no row, with something typed. Return false to leave the
   * key alone (a form around the field then submits as it would).
   */
  onSubmitQuery: () => boolean
  className?: string
  style?: CSSProperties
  /** A click inside, caught on its way down (the host's followed-link mark). */
  onClickCapture?: MouseEventHandler<HTMLElement>
  /** The element, for the host's outside-click test. */
  ref?: Ref<HTMLElement | null>
}

const BLOCK = { display: 'block' } satisfies CSSProperties

/**
 * kithtown/ui's `st-search`, driving this site's own search: the field
 * (`SearchField`) and the list (`SearchListbox`) are this site's, in the
 * element's light DOM (`own`), and the element works them as one combobox:
 * its ARIA, the arrow keys over the results (`aria-selected`, which the rows'
 * highlight styles key on) and Enter. What a result opens and what the
 * query's Enter does stay the host's (`onPick`, `onSubmitQuery`), as do
 * opening, closing and Escape.
 *
 * Define the element before the field can take the focus (`defineSearchBox`,
 * at the top of the island that draws it): Chromium leaves `:focus-within`
 * off the slotted field's own wrappers (`SearchField`'s focus ring) when the
 * element's shadow root arrives after the field was focused, until the next
 * focus. Here it is only loaded in case it was not, after the first render.
 */
export function SearchBox({
  children,
  onPick,
  onSubmitQuery,
  className,
  style,
  onClickCapture,
  ref,
}: SearchBoxProps) {
  const element = useRef<HTMLElement>(null)
  useImperativeHandle<HTMLElement | null, HTMLElement | null>(ref, () => element.current, [])
  const handlers = useRef({ onPick, onSubmitQuery })
  handlers.current = { onPick, onSubmitQuery }

  useEffect(() => {
    import('kithtown/ui/search').catch(() => undefined)
    const box = element.current
    if (!box) return
    const pick = (event: Event) => {
      const { index } = (event as CustomEvent<{ index: number }>).detail
      event.preventDefault()
      handlers.current.onPick(index)
    }
    const submit = (event: Event) => {
      if (handlers.current.onSubmitQuery()) event.preventDefault()
    }
    box.addEventListener('st-option', pick)
    box.addEventListener('st-submit', submit)
    return () => {
      box.removeEventListener('st-option', pick)
      box.removeEventListener('st-submit', submit)
    }
  }, [])

  return createElement(
    'st-search',
    // A box before its script arrives, as after.
    { own: true, ref: element, className, style: { ...BLOCK, ...style }, onClickCapture },
    children
  )
}
