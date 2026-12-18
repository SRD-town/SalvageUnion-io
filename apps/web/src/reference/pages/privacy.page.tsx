/**
 * `/privacy` — the site's privacy policy: accounts, sheets, Games, photos and
 * what the browser keeps. The Discord bot's own policy stays at
 * `/bot/privacy`, the address Discord's developer portal names.
 *
 * A plain static document, in the two bot policies' dress: no islands, no data.
 */

import { privacyBasics } from 'kithtown/core/privacy'
import { InlineRef, Slab } from '../../components/index'
import { space } from '../../design/tokens'
import { appPath } from '../../lib/appBase'
import { SITE_URL, WEBSITE } from '../../lib/constants'
import { BOLD, bulletList, proseColumn, SMALL_PRINT } from '../../lib/docPageStyles'
import { DOC_PAGES } from '../../lib/docPages'
import { pageTitle } from '../../lib/pageTitle'
import { pagesCopy } from '../../messages/reference-pages'
import { DocPage } from '../DocPage'
import type { PageModule, PageResult } from '../types'

const BODY = proseColumn(space[16])
const LIST = bulletList(space[4], 'padding')
const AFTER_LIST = { marginTop: space[8] }

const LAST_UPDATED = '17 December 2026'

/** What every Kith Framework family site says the same way: who runs it, email, rights and the rest. */
const BASICS = privacyBasics({
  site: 'SalvageUnion.io',
  contact: 'admin@salvageunion.io',
  signIn: 'kith',
})

/** The page's h2s, in order: its "On this page" rail. */
const CONTENTS = [
  pagesCopy('yourAccount'),
  pagesCopy('whatWeStore'),
  pagesCopy('whereItIsKept'),
  pagesCopy('whoCanSeeIt'),
  pagesCopy('onYourDevice'),
  pagesCopy('errorDiagnostics'),
  pagesCopy('analytics'),
  pagesCopy('thirdParties'),
  pagesCopy('exportAndDelete'),
  ...BASICS.map((section) => section.heading),
]

const TITLE = pageTitle(pagesCopy('privacyPolicy'))
const DESCRIPTION = pagesCopy('sitePrivacyDescription')
const PAGE_URL = `${SITE_URL}${DOC_PAGES.privacy.href}`

function page(): PageResult {
  return {
    meta: {
      title: TITLE,
      description: DESCRIPTION,
      structuredData: {
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        name: TITLE,
        description: DESCRIPTION,
        url: PAGE_URL,
        isPartOf: WEBSITE,
      },
    },
    children: (
      <DocPage
        title={pagesCopy('sitePrivacyHeading')}
        measure="48rem"
        gap={space[24]}
        contents={CONTENTS}
      >
        <p style={SMALL_PRINT}>{pagesCopy('lastUpdated', { lastUpdated: LAST_UPDATED })}</p>

        <section style={BODY}>
          <p style={BOLD}>{pagesCopy('sitePrivacyShort')}</p>

          <div>
            <Slab as="h2" label={pagesCopy('yourAccount')} />
            <p>{pagesCopy('sitePrivacyAccountIs')}</p>
            <p style={AFTER_LIST}>{pagesCopy('sitePrivacyAccountKeeps')}</p>
            <p style={AFTER_LIST}>{pagesCopy('sitePrivacySession')}</p>
          </div>

          <div>
            <Slab as="h2" label={pagesCopy('whatWeStore')} />
            <ul style={LIST}>
              <li>
                <strong>{pagesCopy('sitePrivacySheetsLabel')}</strong>{' '}
                {pagesCopy('sitePrivacySheets')}
              </li>
              <li>
                <strong>{pagesCopy('sitePrivacyGamesLabel')}</strong>{' '}
                {pagesCopy('sitePrivacyGames')}
              </li>
              <li>
                <strong>{pagesCopy('sitePrivacyPhotosLabel')}</strong>{' '}
                {pagesCopy('sitePrivacyPhotos')}
              </li>
              <li>
                <strong>{pagesCopy('sitePrivacyFeedbackLabel')}</strong>{' '}
                {pagesCopy('sitePrivacyFeedback')}
              </li>
            </ul>
            <p style={AFTER_LIST}>
              {pagesCopy('sitePrivacyBot')}{' '}
              <InlineRef href="/bot/privacy/" style={BOLD}>
                {pagesCopy('sitePrivacyBotLink')}
              </InlineRef>
              .
            </p>
          </div>

          <div>
            <Slab as="h2" label={pagesCopy('whereItIsKept')} />
            <p>{pagesCopy('sitePrivacyHosting')}</p>
            <p style={AFTER_LIST}>{pagesCopy('sitePrivacyBackups')}</p>
          </div>

          <div>
            <Slab as="h2" label={pagesCopy('whoCanSeeIt')} />
            <ul style={LIST}>
              <li>
                <strong>{pagesCopy('sitePrivacySeeShelfLabel')}</strong>{' '}
                {pagesCopy('sitePrivacySeeShelf')}
              </li>
              <li>
                <strong>{pagesCopy('sitePrivacySeeGameLabel')}</strong>{' '}
                {pagesCopy('sitePrivacySeeGame')}
              </li>
              <li>
                <strong>{pagesCopy('sitePrivacySeeSharedLabel')}</strong>{' '}
                {pagesCopy('sitePrivacySeeShared')}
              </li>
              <li>
                <strong>{pagesCopy('sitePrivacySeeHomebrewLabel')}</strong>{' '}
                {pagesCopy('sitePrivacySeeHomebrew')}
              </li>
              <li>
                <strong>{pagesCopy('sitePrivacySeePhotoLabel')}</strong>{' '}
                {pagesCopy('sitePrivacySeePhoto')}
              </li>
            </ul>
          </div>

          <div>
            <Slab as="h2" label={pagesCopy('onYourDevice')} />
            <p>{pagesCopy('sitePrivacyDeviceIntro')}</p>
            <ul style={{ ...LIST, ...AFTER_LIST }}>
              <li>
                <strong>{pagesCopy('sitePrivacyDeviceCacheLabel')}</strong>{' '}
                {pagesCopy('sitePrivacyDeviceCache')}
              </li>
              <li>
                <strong>{pagesCopy('sitePrivacyDeviceCopyLabel')}</strong>{' '}
                {pagesCopy('sitePrivacyDeviceCopy')}
              </li>
              <li>
                <strong>{pagesCopy('sitePrivacyDevicePrefsLabel')}</strong>{' '}
                {pagesCopy('sitePrivacyDevicePrefs')}
              </li>
            </ul>
          </div>

          <div>
            <Slab as="h2" label={pagesCopy('errorDiagnostics')} />
            <p>{pagesCopy('sitePrivacyErrors')}</p>
          </div>

          <div>
            <Slab as="h2" label={pagesCopy('analytics')} />
            <p>{pagesCopy('sitePrivacyAnalytics')}</p>
          </div>

          <div>
            <Slab as="h2" label={pagesCopy('thirdParties')} />
            <ul style={LIST}>
              <li>
                <strong>{pagesCopy('discord')}</strong> {pagesCopy('sitePrivacyDiscord')}
              </li>
              <li>
                <strong>{pagesCopy('kithTown')}</strong> {pagesCopy('sitePrivacyKith')}
              </li>
              <li>
                <strong>{pagesCopy('cloudflare')}</strong> {pagesCopy('sitePrivacyCloudflare')}
              </li>
              <li>
                <strong>{pagesCopy('github')}</strong> {pagesCopy('hostsThePublicIssues')}
              </li>
              <li>
                <strong>{pagesCopy('koFi')}</strong> {pagesCopy('sitePrivacyKoFi')}
              </li>
            </ul>
          </div>

          <div>
            <Slab as="h2" label={pagesCopy('exportAndDelete')} />
            <p>
              <InlineRef href={appPath('/settings')} style={BOLD}>
                {pagesCopy('settings')}
              </InlineRef>{' '}
              {pagesCopy('sitePrivacyExport')} {pagesCopy('sitePrivacyDelete')}
            </p>
            <p style={AFTER_LIST}>
              {pagesCopy('sitePrivacyOutlast')}{' '}
              <InlineRef href="mailto:admin@salvageunion.io" style={BOLD}>
                {pagesCopy('contactSalvageunionIo')}
              </InlineRef>
              .
            </p>
          </div>

          {BASICS.map((section) => (
            <div key={section.id}>
              <Slab as="h2" label={section.heading} />
              {section.paragraphs.map((line, index) => (
                <p key={line} style={index > 0 ? AFTER_LIST : undefined}>
                  {line}
                </p>
              ))}
              {section.items ? (
                <ul style={{ ...LIST, ...AFTER_LIST }}>
                  {section.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          ))}
        </section>
      </DocPage>
    ),
  }
}

export const privacyPage: PageModule = {
  pattern: '/privacy',
  page,
}
