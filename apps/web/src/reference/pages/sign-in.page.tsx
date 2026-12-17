/**
 * `/sign-in/`, `/sign-up/` and `/reset-password/` — this site's own sign-in
 * pages, in its look and on its address. The account is a Kith.town account
 * (`SignInIsland`): "Sign in" signs in at once when the visitor is already
 * signed in on Kith.town, and lands here otherwise (`worker/auth` `ownSignIn`).
 * Never indexed.
 */

import type { SignInView } from 'kithtown/ui/react/sign-in'
import { space } from '../../design/tokens'
import { pageTitle } from '../../lib/pageTitle'
import { pagesCopy } from '../../messages/reference-pages'
import { Island } from '../../runtime/Island'
import type { PageModule, PageResult } from '../types'

const COLUMN = {
  maxWidth: '28rem',
  marginInline: 'auto',
  paddingBlock: space[40],
  paddingInline: space[16],
} as const

function pageFor(view: SignInView, title: string): () => PageResult {
  return () => ({
    meta: {
      title: pageTitle(title),
      description: pagesCopy('signInDescription'),
      noindex: true,
    },
    children: (
      <div className="su-page-body" style={COLUMN}>
        <Island name="SignInIsland" client="only" props={{ view }} />
      </div>
    ),
  })
}

export const signInPage: PageModule = {
  pattern: '/sign-in',
  page: pageFor('sign-in', pagesCopy('signInTitle')),
}
export const signUpPage: PageModule = {
  pattern: '/sign-up',
  page: pageFor('sign-up', pagesCopy('signUpTitle')),
}
export const resetPasswordPage: PageModule = {
  pattern: '/reset-password',
  page: pageFor('reset', pagesCopy('resetPasswordTitle')),
}
