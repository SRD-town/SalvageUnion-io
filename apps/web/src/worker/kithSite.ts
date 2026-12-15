/**
 * Kith's door in (ADR-070, [kith.md §6](../../../../docs/architecture/kith.md)), by
 * service binding: Kith's `wrangler.jsonc` names this entrypoint. Only a Worker
 * on this Cloudflare account can bind it; that is the access control. The
 * `caller` prop is a label, so a binding made for something else (a preview, a
 * test) is refused rather than trusted.
 */
import { WorkerEntrypoint } from 'cloudflare:workers'
import type { BotRelay } from 'game-domain/botWire'
import type { KithBinding } from 'kithtown/client'
import { d1Sql } from 'kithtown/worker/d1'
import type { GameRoomStub } from './roomStubs'
import { rooms } from './roomStubs'
import type { SharedDb } from './shared/db'
import type { CallDeps } from './shared/gameCalls'
import type { Provisioned, ProvisionInput } from './shared/kithSite'
import { ProvisionRefusal, provision } from './shared/kithSite'

type KithSiteEnv = { SHARED: SharedDb; BOT?: BotRelay; KITH?: KithBinding }

/** What Kith gets back: the Game, or why not in words for the Mediator. */
export type KithSiteAnswer = ({ ok: true } & Provisioned) | { ok: false; refusal: string }

/** @public Loaded by workerd: Kith's binding names it as its `entrypoint`. */
export class KithSite extends WorkerEntrypoint<KithSiteEnv, { caller?: string }> {
  /**
   * Make the Mediator's account, Game and its Kith link here for a Kith table,
   * or find them. A refusal comes back as words for the Mediator; anything else
   * is logged here and reaches Kith as a bare failure, its text kept back.
   */
  async provision(input: ProvisionInput): Promise<KithSiteAnswer> {
    // A binding made for something else is a mistake in its set-up, not a Mediator's refusal.
    if (this.ctx.props?.caller !== 'kith') throw new Error('not_kith')
    try {
      const made = await provision(input, {
        db: this.env.SHARED,
        sql: d1Sql(this.env.SHARED as never),
        game: (gameId) => rooms().GameRoom.getByName(gameId) as unknown as GameRoomStub,
        account: (discordId) =>
          rooms().AccountRoom.getByName(discordId) as unknown as ReturnType<CallDeps['account']>,
        bot: this.env.BOT,
        kith: this.env.KITH,
        newId: () => crypto.randomUUID(),
      })
      return { ok: true, ...made }
    } catch (error) {
      if (error instanceof ProvisionRefusal) return { ok: false, refusal: error.message }
      console.error('Kith’s provision failed', error)
      throw new Error('provision_failed')
    }
  }
}
