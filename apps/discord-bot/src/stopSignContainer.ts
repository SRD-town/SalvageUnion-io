/**
 * The Stop Sign's post: what a Game's bound channel reads when someone at the
 * table shows the Stop Sign in Play (`src/worker/relay.ts#handlePostStop`).
 *
 * The family's stop-sign words (`kithtown/bot/stop-sign`), the same as Kith
 * posts for a table it runs, set in this bot's container: who showed it is
 * never said, as Play does not say it either, and no reason is asked for
 * (Core Book p.13). Pure.
 */

import { stopSignWords } from 'kithtown/bot/stop-sign'
import { DISCORD_NEUTRAL_ACCENT } from 'salvageunion-reference'
import type { ContainerData } from './container'

export function stopSignContainer(): ContainerData {
  const words = stopSignWords()
  return {
    accent: DISCORD_NEUTRAL_ACCENT,
    blocks: [
      { kind: 'text', content: `## ${words.title}` },
      { kind: 'text', content: words.body },
      { kind: 'text', content: `-# ${words.note}` },
    ],
  }
}
