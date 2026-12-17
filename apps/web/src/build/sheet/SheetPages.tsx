import { Button } from '../../components/index'
import { buildSheetCopy } from '../../messages/build-sheet'
import type { SheetTab } from './sheetTab.model'
import { sheetTabHref } from './sheetTab.model'

const TAB_LABEL: Record<SheetTab, string> = {
  sheet: buildSheetCopy('sheetTab'),
  story: buildSheetCopy('storyTab'),
  log: buildSheetCopy('logTab'),
}

/**
 * The sheet's pages, right of the name on the band (the shared sheet layout):
 * each a link that names its tab, the page you are on an ink plate (a
 * here-state is ink), as the phone's Pilot/Mech/Crawler switch draws it.
 * Inside another page (Play's crewmate sheet and sheet pane) the host owns the
 * address, so `pick` swaps the page in place: buttons, the shown one pressed.
 */
export function SheetPages({
  tabs,
  here,
  path,
  pick,
}: {
  tabs: readonly SheetTab[]
  here: SheetTab
  path: string
  pick?: (tab: SheetTab) => void
}) {
  return (
    <nav
      aria-label={buildSheetCopy('sheetPages')}
      className="su-sheet-pages"
      data-fill-copy=""
      data-print="hide"
    >
      {tabs.map((tab) =>
        pick ? (
          <Button
            key={tab}
            type="button"
            onClick={() => pick(tab)}
            aria-current={tab === here ? 'true' : undefined}
            variant={tab === here ? 'ink' : undefined}
            size="compact"
            className="su-page-action"
          >
            {TAB_LABEL[tab]}
          </Button>
        ) : (
          <Button
            key={tab}
            href={sheetTabHref(path, tab)}
            aria-current={tab === here ? 'page' : undefined}
            variant={tab === here ? 'ink' : undefined}
            size="compact"
            className="su-page-action"
          >
            {TAB_LABEL[tab]}
          </Button>
        )
      )}
    </nav>
  )
}
