import { SIGN_IN_PAGES } from '../../lib/auth/paths'
import { unionBarCopy } from '../../messages/components-union-bar'
import { Button } from '../index'

type CreateAccountLinkProps = {
  /** The bar's outlined look (`su-union-bar__action`), or the drawer's. */
  className?: string
  variant?: 'ghost' | 'default'
}

/**
 * Create account, beside every Sign in, as on every Kith.town site: this
 * site's own page for a new Kith.town account (`/sign-up/`). A site path,
 * loaded as a document.
 */
export function CreateAccountLink({ className, variant = 'ghost' }: CreateAccountLinkProps) {
  return (
    <Button
      href={SIGN_IN_PAGES.signUp}
      linkAs="a"
      variant={variant}
      size="compact"
      {...(className ? { className } : {})}
    >
      {unionBarCopy('createAccount')}
    </Button>
  )
}
