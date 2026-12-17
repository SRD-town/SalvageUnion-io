import type { SignInView } from 'kithtown/ui/react/sign-in'
import { SignIn } from 'kithtown/ui/react/sign-in'
import { AUTH_PATHS, KITH, SIGN_IN_PAGES, SITE_HOST } from '../../lib/auth/paths'

/** Every way in, in order: the kit's `methods`. */
const METHODS = ['email', 'google', 'discord'].join(' ')

/** Discord and Google pass through Kith.town only as redirects, and come straight back. */
const through = (provider: 'discord' | 'google'): string =>
  `${AUTH_PATHS.handOff}/?from=${KITH.name}&sign-in=${provider}`

/**
 * SignInIsland — the site's own sign-in, create-account and reset pages: the
 * kit's `<st-sign-in>` in this site's look, on this site's address. The account
 * is a Kith.town account, and the form says so; email and password go to
 * Kith.town from this site's Worker (`AUTH_PATHS.relay`), never from the page.
 * Client-only: the element draws nothing on the server.
 */
export function SignInIsland({ view }: { view: SignInView }) {
  // A Preview or local build has no Kith.town to relay to: Discord's own round trip only.
  if (window.location.hostname !== SITE_HOST)
    return (
      <SignIn
        view="sign-in"
        methods="discord"
        site="SalvageUnion.io"
        paths={{ discord: AUTH_PATHS.signIn }}
      />
    )
  return (
    <SignIn
      view={view}
      methods={METHODS}
      site="SalvageUnion.io"
      account="Kith.town"
      signInHref={SIGN_IN_PAGES.signIn}
      signUpHref={SIGN_IN_PAGES.signUp}
      paths={{
        passwordSignIn: `${AUTH_PATHS.relay}sign-in/`,
        signUp: `${AUTH_PATHS.relay}sign-up/`,
        forgotPassword: `${AUTH_PATHS.relay}forgot/`,
        resetPassword: `${AUTH_PATHS.relay}reset/`,
        discord: through('discord'),
        google: through('google'),
      }}
    />
  )
}
