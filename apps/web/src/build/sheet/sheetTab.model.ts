/**
 * A Live Sheet's pages (the shared sheet layout's tabs, right of the name):
 * Sheet, Story and Log, each a real address, `?tab=story`. The Sheet page is
 * the dashboard; Story is the unit's words (its strip keeps its short lines
 * too); Log is the Change Log, for a sheet the viewer may write.
 */

import { useRouter } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { createContext, useContext, useEffect, useState } from 'react'

export type SheetTab = 'sheet' | 'story' | 'log'

export const SHEET_TABS: readonly SheetTab[] = ['sheet', 'story', 'log']

/** A raw `?tab=` as a page, the Sheet for anything else. */
function sheetTab(raw: unknown): SheetTab {
  return raw === 'story' || raw === 'log' ? raw : 'sheet'
}

/**
 * The tab's address: this page's path with the tab it names (every link names
 * its tab, so only one reads as here). A path, so the router takes it in place.
 */
export function sheetTabHref(path: string, tab: SheetTab): string {
  return `${path}?tab=${tab}`
}

/** The page being shown, from the address (`?tab=`), live as it changes, and the path it is on. */
export function useSheetTabFromAddress(): { tab: SheetTab; path: string } {
  const router = useRouter({ warn: false })
  const read = (): SheetTab => {
    // A router stands in for the address where there is one (a test's partial
    // router may have no state: then the address is read directly).
    const search: unknown = router?.state?.location?.search
    if (search && typeof search === 'object') return sheetTab((search as { tab?: unknown }).tab)
    if (typeof location === 'undefined') return 'sheet'
    return sheetTab(new URLSearchParams(location.search).get('tab'))
  }
  const path = (): string =>
    router?.state?.location?.pathname ?? (typeof location === 'undefined' ? '/' : location.pathname)
  const [tab, setTab] = useState<SheetTab>(read)
  // biome-ignore lint/correctness/useExhaustiveDependencies: `read` follows `router`
  useEffect(() => {
    setTab(read())
    if (typeof router?.subscribe !== 'function') return
    return router.subscribe('onResolved', () => setTab(read()))
  }, [router])
  return { tab, path: path() }
}

/** The page a sheet's body draws (`LiveSheet` provides it). */
export const SheetTabContext = createContext<SheetTab>('sheet')

export const useSheetTab = (): SheetTab => useContext(SheetTabContext)

/**
 * The Change Log as a page (`Sheet`, for a sheet the viewer may write): the
 * Log tab shows only where there is one.
 */
export const SheetLogContext = createContext<ReactNode>(null)

/**
 * Whether a sheet owns the page it is on, so its pages may show and read
 * `?tab=`. False where it is opened inside another page (Play's crewmate
 * sheet): there it is the Sheet page alone, and the host's address is not its.
 */
export const SheetOwnsPage = createContext(true)
