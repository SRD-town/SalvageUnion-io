/**
 * useFeedMark — whether Play's bar wears "New in the Feed" (r4 B7,
 * `feedMark.model.ts`): up when somebody else's line lands while the Feed is
 * out of sight, down once the Feed is on the screen again (the mark's own
 * jump, a scroll, its tab).
 */

import { useEffect, useRef, useState } from 'react'
import type { FeedEntry } from './feed.model'
import { feedOutOfSight, newestFromOthers, raisesMark } from './feedMark.model'

/**
 * The kit's region a slotted element shows in (`st-live`'s main, side or
 * bottom), which scrolls and clips it; null outside the dashboard.
 */
function regionOf(el: Element): HTMLElement | null {
  return el.closest('[slot], st-live > *')?.assignedSlot?.parentElement ?? null
}

/**
 * The part of the Feed section's box on the screen, in the window: clipped
 * to the region that scrolls it. Null while no pane on the screen holds it,
 * or its region shows none of it.
 */
function feedBox(feedId: string): { top: number; bottom: number } | null {
  const feed = document.getElementById(feedId)
  if (feed === null) return null
  const { top, bottom } = feed.getBoundingClientRect()
  // A pane kept but not shown has no box at all.
  if (top === 0 && bottom === 0) return null
  const region = regionOf(feed)?.getBoundingClientRect()
  if (!region) return { top, bottom }
  const seen = { top: Math.max(top, region.top), bottom: Math.min(bottom, region.bottom) }
  return seen.top < seen.bottom ? seen : null
}

export function useFeedMark(
  entries: readonly FeedEntry[],
  /** The Feed section's element id (`PlayFeedSection`). */
  feedId: string
): { shown: boolean; clear: () => void } {
  const newest = newestFromOthers(entries)
  const before = useRef<string | null | undefined>(undefined)
  const [shown, setShown] = useState(false)
  useEffect(() => {
    const was = before.current
    before.current = newest
    if (raisesMark(was, newest, feedOutOfSight(feedBox(feedId), window.innerHeight))) {
      setShown(true)
    }
  }, [newest, feedId])
  // The Feed came into sight by itself (a scroll, its tab): the mark has done its job.
  useEffect(() => {
    if (!shown) return
    const check = () => {
      if (!feedOutOfSight(feedBox(feedId), window.innerHeight)) setShown(false)
    }
    // Capture: the panes scroll, not the window; the kit's regions scroll in
    // its shadow root, whose scrolls never reach the window. Every region, so
    // the Feed moving between them (crossing `lg`) changes nothing.
    const regions = [
      ...(document.querySelector('st-live')?.shadowRoot?.querySelectorAll<HTMLElement>('[part]') ??
        []),
    ]
    window.addEventListener('scroll', check, { capture: true, passive: true })
    for (const region of regions) region.addEventListener('scroll', check, { passive: true })
    return () => {
      window.removeEventListener('scroll', check, { capture: true })
      for (const region of regions) region.removeEventListener('scroll', check)
    }
  }, [shown, feedId])
  return { shown, clear: () => setShown(false) }
}
