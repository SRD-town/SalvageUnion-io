/**
 * The table's events, as the Game's bound channel reads them (the kit relay's
 * `events`, `src/worker/relay.ts`): what members did in the app, one quiet
 * line each, a burst as one message with no heading. The lines arrive printed
 * by the kit (`eventLines`: one line each, Markdown escaped, capped, "and N
 * more"); the transport pings nobody with them. Pure.
 */

import { DISCORD_NEUTRAL_ACCENT } from 'salvageunion-reference'
import type { ContainerData } from './container'

export function tableEventsContainer(printed: readonly string[]): ContainerData {
  return {
    accent: DISCORD_NEUTRAL_ACCENT,
    blocks: [{ kind: 'text', content: printed.map((line) => `-# ${line}`).join('\n') }],
  }
}
