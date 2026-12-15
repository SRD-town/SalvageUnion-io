/**
 * The window's scrollbar width as `--su-scrollbar` on <html>, so the page
 * column's centred measure (`100vw` less it, `partials/page-shell.css`) lands where the
 * layout's own centring does.
 */
export function trackScrollbarWidth(): void {
  const root = document.documentElement
  // The root's box, not its `clientWidth`: with `scrollbar-gutter: stable`
  // (foundation.css) Chromium reports the root's clientWidth as the whole
  // window, scrollbar and all, while its box stops at the gutter.
  const measure = () =>
    root.style.setProperty(
      '--su-scrollbar',
      `${Math.max(0, Math.round(window.innerWidth - root.getBoundingClientRect().width))}px`
    )
  measure()
  window.addEventListener('resize', measure)
  new ResizeObserver(measure).observe(root)
}
