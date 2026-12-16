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
import { accountByDiscordId } from './shared/accounts'
import type { SharedDb } from './shared/db'
import type { CallDeps } from './shared/gameCalls'
import type { AdoptInput, Provisioned, ProvisionInput, SeatInput } from './shared/kithSite'
import { adopt, ProvisionRefusal, provision, seat, seated } from './shared/kithSite'

type KithSiteEnv = { SHARED: SharedDb; BOT?: BotRelay; KITH?: KithBinding }

/** What Kith gets back: the Game, or why not in words for the Mediator. */
export type KithSiteAnswer = ({ ok: true } & Provisioned) | { ok: false; refusal: string }

/** What `account` answers Kith: whether this Discord id has an account here, and where its owner manages it. */
type KithSiteAccount = { held: boolean; url: string }

/** Where a player downloads or deletes their account here (`/build/settings`). */
const ACCOUNT_PAGE = 'https://salvageunion.io/build/settings'

/** @public Loaded by workerd: Kith's binding names it as its `entrypoint`. */
export class KithSite extends WorkerEntrypoint<KithSiteEnv, { caller?: string }> {
  /**
   * Make the Mediator's account, Game and its Kith link here for a Kith table,
   * or find them. A refusal comes back as words for the Mediator; anything else
   * is logged here and reaches Kith as a bare failure, its text kept back.
   */
  provision(input: ProvisionInput): Promise<KithSiteAnswer> {
    return answer(this.ctx.props, 'provision', () => provision(input, depsOf(this.env)))
  }

  /**
   * Link a Game made here alone to the Kith table Kith made for it (Kith's
   * back-port), once its Mediator has signed in to Kith. Answered as `provision` is.
   */
  adopt(input: AdoptInput): Promise<KithSiteAnswer> {
    return answer(this.ctx.props, 'adopt', () => adopt(input, depsOf(this.env)))
  }

  /**
   * Whether `discordId` has an account here, for Kith's Account page, which
   * lists the person's site accounts and links each to its own page. Reads
   * only: nothing is made, and nothing of the account crosses but `held`.
   */
  async account(input: { discordId: string }): Promise<KithSiteAccount> {
    if (this.ctx.props?.caller !== 'kith') throw new Error('not_kith')
    const found =
      typeof input?.discordId === 'string' && input.discordId !== ''
        ? await accountByDiscordId(this.env.SHARED, input.discordId)
        : null
    return { held: found !== null, url: ACCOUNT_PAGE }
  }

  /**
   * Seat a player who joined the Kith table in the Game here linked to it, as
   * its own invite link seats them. Answered as `provision` is.
   */
  seat(input: SeatInput): Promise<KithSiteAnswer> {
    return answer(this.ctx.props, 'seat', () => seat(input, depsOf(this.env)))
  }

  /**
   * Whether somebody plays here in the Game linked to a Kith table, and its
   * Mediator's Discord id: Kith's check before it seats them there for joining here.
   */
  seated(input: { discordId: string; kithCampaignId: string }): Promise<{
    seated: boolean
    gm: string | null
  }> {
    if (this.ctx.props?.caller !== 'kith') throw new Error('not_kith')
    return seated(this.env.SHARED, input)
  }
}

/** What provisioning reaches here. Outside the class: RPC answers every method on it. */
function depsOf(env: KithSiteEnv) {
  return {
    db: env.SHARED,
    sql: d1Sql(env.SHARED as never),
    game: (gameId: string) => rooms().GameRoom.getByName(gameId) as unknown as GameRoomStub,
    account: (discordId: string) =>
      rooms().AccountRoom.getByName(discordId) as unknown as ReturnType<CallDeps['account']>,
    bot: env.BOT,
    kith: env.KITH,
    newId: () => crypto.randomUUID(),
  }
}

/** One of Kith's calls, answered: a refusal in words, anything else logged and kept back. */
async function answer(
  props: { caller?: string } | undefined,
  call: string,
  work: () => Promise<Provisioned>
): Promise<KithSiteAnswer> {
  // A binding made for something else is a mistake in its set-up, not a Mediator's refusal.
  if (props?.caller !== 'kith') throw new Error('not_kith')
  try {
    return { ok: true, ...(await work()) }
  } catch (error) {
    if (error instanceof ProvisionRefusal) return { ok: false, refusal: error.message }
    console.error(`Kith’s ${call} failed`, error)
    throw new Error(`${call}_failed`)
  }
}
