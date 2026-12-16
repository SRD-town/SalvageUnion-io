type LiveHost = HTMLElement & { updateComplete?: Promise<unknown> }

/**
 * Runs `then` once the `st-live` that holds `inside` (or is it) has drawn its
 * latest `open`: below `lg` the kit shows and shuts the panes, so a pane only
 * takes focus or scrolls into view after it.
 */
export function afterKit(inside: Element | null, then: () => void): void {
  const done = (inside?.closest('st-live') as LiveHost | null)?.updateComplete
  if (done) void done.then(then)
  else then()
}
