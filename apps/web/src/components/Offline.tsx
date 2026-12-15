import { PRODUCT } from 'game-domain/product'
import { APP_BASE } from '../lib/appBase'
import { PAGE_MEASURE } from '../lib/pageMeasure'
import { componentsCopy } from '../messages/components'
import { State } from './containers/State'
import { Button, ChapterBand } from './index'
import { GREY_HEADER } from './referenceEntity/card/cardChrome'

/**
 * The offline content (`reference/pages/offline.page.tsx`): the not-found
 * page's frame (`NotFound`: the null band, grey, with its title alone, then
 * the lede) without its search, which has no index to read offline unless a
 * search already fetched it.
 *
 * Its exits are the two places the device always holds (the home page and the
 * app's shell are precached) and, first, the page that was asked for: the
 * service worker draws this at that page's own address, so "Try again" is a
 * link to the same address (an empty `href`) and needs no script. It is the
 * page's one action, so it alone is rust.
 */
export function Offline() {
  return (
    <div className="su-not-found">
      <ChapterBand measure={PAGE_MEASURE} fill={GREY_HEADER}>
        {componentsCopy('offline')}
      </ChapterBand>
      <State
        kind="offline"
        className="su-not-found__body su-page-body"
        actionsClassName="su-offline__exits"
        actions={
          <>
            <Button href="" variant="primary">
              {componentsCopy('offlineTryAgain')}
            </Button>
            <Button href="/" variant="ghost">
              {componentsCopy('offlineHome')}
            </Button>
            <Button href={`${APP_BASE}/`} variant="ghost">
              {PRODUCT.build}
            </Button>
          </>
        }
      >
        <p className="su-not-found__lede">
          <strong>{componentsCopy('offlineYouAreOffline')}</strong>{' '}
          {componentsCopy('offlineNoSavedCopy')}
        </p>
      </State>
    </div>
  )
}
