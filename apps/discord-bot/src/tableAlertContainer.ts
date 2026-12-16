/**
 * The Mediator's alert to the table (Tell the table in Play), as the Game's
 * bound channel reads it (the kit relay's `alert`, `src/worker/relay.ts`): the
 * Mediator's own words, already trimmed and capped by the kit (`alertText`),
 * under a fixed heading. The transport pings nobody with them. Pure.
 */

import { DISCORD_NEUTRAL_ACCENT } from 'salvageunion-reference'
import type { ContainerData } from './container'

export function tableAlertContainer(message: string): ContainerData {
  return {
    accent: DISCORD_NEUTRAL_ACCENT,
    blocks: [
      { kind: 'text', content: '## From the Mediator' },
      { kind: 'text', content: message },
    ],
  }
}
