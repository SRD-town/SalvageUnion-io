/**
 * `/.well-known/security.txt` (RFC 9116): where a vulnerability is reported.
 *
 * It says what the repository's `SECURITY.md` says and nothing more: the
 * private advisory form is the one contact, and that file the policy. A
 * machine-read format, so its field names are the RFC's, not the catalogue's.
 *
 * `Expires` is required and must be in the future: it is written from the
 * build's own clock, {@link VALID_DAYS} ahead, so every deploy renews it and
 * no date is kept by hand. A site not deployed for that long says, truthfully,
 * that nobody has confirmed the contact since.
 */

import { SITE_URL } from '../../lib/constants'
import type { EndpointModule } from '../types'

const REPO = 'https://github.com/kith-town/SalvageUnion-io'

/** How long one build's file stands: under the year the RFC recommends. */
const VALID_DAYS = 180

/** The file's path under the site's root, and under `dist`. */
const SECURITY_TXT_PATH = '.well-known/security.txt'

/** The file as built at `now`. */
export function securityTxt(now: Date): string {
  const expires = new Date(now.getTime() + VALID_DAYS * 24 * 60 * 60 * 1000)
  // Whole seconds: RFC 3339, as the RFC's own examples write it.
  const stamp = `${expires.toISOString().slice(0, 19)}Z`
  return [
    `Contact: ${REPO}/security/advisories/new`,
    `Expires: ${stamp}`,
    'Preferred-Languages: en',
    `Canonical: ${SITE_URL}/${SECURITY_TXT_PATH}`,
    `Policy: ${REPO}/blob/main/SECURITY.md`,
    '',
  ].join('\n')
}

export const securityTxtEndpoint: EndpointModule = {
  pattern: SECURITY_TXT_PATH,
  contentType: 'text/plain; charset=utf-8',
  body: () => securityTxt(new Date()),
}
