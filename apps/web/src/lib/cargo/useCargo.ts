import type { UnitsStore } from '../../replica/units'
/**
 * useCargo — store-backed wrapper around the pure `cargoTransfer` reducer.
 * Owns persistence only: state is derived from the passed
 * entities on every render, an action runs the reducer, and on success the
 * changed sides are written back through the entity store (mech `cargoLots`;
 * crawler `cargoLots` + `scrapPool`).
 *
 * The mech/crawler variant lanes consume this read-only — the reducer
 * semantics (whole-lot stow, cap-checked load, bulk split, scrap TL-bucket
 * round-trip) live in cargoTransfer.ts.
 */

import type { CargoLot } from 'game-domain/schemas/cargoLot'
import type { Crawler } from 'game-domain/schemas/crawler'
import type { Mech } from 'game-domain/schemas/mech'
import { mechMaxCargo } from 'salvageunion-reference/rules'
import { libCargoCopy } from '../../messages/lib-cargo'
import { LIVE_SHEET_MANUAL } from '../../replica/provenance'
import type { ChangeMeta } from '../../replica/units'
import { useUnits } from '../../replica/units'
import { failureMessage } from '../connection/useServerAction'
import type {
  CargoBoundaryState,
  CargoTransferAction,
  CargoTransferResult,
  CargoUsage,
} from './cargoTransfer'
import { cargoTransfer, carrierCargoUsage, scrapPoolBucket, unstowAction } from './cargoTransfer'

type UseCargoOptions = {
  /** The mech side of the boundary (null/undefined when no mech is docked). */
  mech?: Mech | null
  /**
   * The assigned pilot's ability refs. Beefcake raises the piloted MECH's Cargo
   * Capacity by 6 (ADR-029), so cargo capacity cannot be derived from the mech
   * alone. Absent = unlinked, which correctly contributes nothing.
   */
  pilotAbilities?: string[]
  /** The crawler side (null/undefined when no crawler is linked). */
  crawler?: Crawler | null
  /** Injectable store hook for testing; the real Zustand store otherwise. */
  store?: UnitsStore
  /** When true every transfer refuses — read-only sheet contexts. */
  readOnly?: boolean
  /**
   * The viewer may not write the crawler: a player's own mech sheet in a Game,
   * whose crawler the Mediator keeps (ADR-038 §5). Every move that writes the
   * crawler side refuses with `CRAWLER_KEPT_BY_MEDIATOR`; the mech hold's own
   * Load and Unload still work.
   */
  crawlerReadOnly?: boolean
  /**
   * Change Log provenance for the writes this hook commits (ADR-022).
   *
   * Defaults to the Live Sheet's manual tag because that is where cargo is
   * moved by hand; a caller in Play should pass `PLAY_TXN` so the
   * log distinguishes an enforced transaction from someone dragging a lot.
   */
  meta?: ChangeMeta
}

/**
 * Why a player's crawler-side cargo moves are closed. The server refuses them
 * (`assertMayEditCrawler`); saying so on the control beats a refusal toast after
 * the press.
 */
export const CRAWLER_KEPT_BY_MEDIATOR = libCargoCopy('mediatorKeepsTheCrawler')

export type UseCargoResult = {
  state: CargoBoundaryState
  /**
   * Why the crawler side is closed to this viewer, or null when it is open.
   * Moves across the boundary and edits to the Storage Bay need it open.
   */
  crawlerLocked: string | null
  /** Mech hold usage (used/cap/free/over). `over` renders honest red pips. */
  usage: CargoUsage
  /** Read a crawler scrap-pool TL bucket (absent buckets read as 0). */
  poolBucket: (tl: number) => number
  /** Mech → crawler, whole lot. SCRAP lots deposit the TL pool bucket. */
  stow: (lotId: string) => Promise<CargoTransferResult>
  /**
   * Undo a stow (r3 F1): the lot back out of the bay, or its Scrap back out of
   * its pool bucket, reduced against both sides as they now stand.
   */
  takeBack: (lot: CargoLot) => Promise<CargoTransferResult>
  /** The mech whose hold this is, or null: the sheet a stow's Undo belongs to. */
  carrierId: string | null
  /** Crawler → mech, cap-checked; bulk lots split and mint a new lot. */
  load: (lotId: string, qty?: number) => Promise<CargoTransferResult>
  /** Pool → mech as a bulk SCRAP lot (merges into a same-TL lot). */
  withdrawScrap: (tl: number, qty: number) => Promise<CargoTransferResult>
  /** Add a lot directly to the mech hold. Needs a mech, NOT a crawler. */
  addMechLot: (lot: CargoLot) => Promise<CargoTransferResult>
  /** Discard a lot from the mech hold, or `qty` of a stack. Needs a mech, NOT a crawler. */
  removeMechLot: (lotId: string, qty?: number) => Promise<CargoTransferResult>
  /** Add a lot directly to the crawler Storage Bay. Needs a crawler, NOT a mech. */
  addCrawlerLot: (lot: CargoLot) => Promise<CargoTransferResult>
  /** Discard a lot from the crawler Storage Bay. Needs a crawler, NOT a mech. */
  removeCrawlerLot: (lotId: string, qty?: number) => Promise<CargoTransferResult>
  /** Break a stowed part down into Scrap in the pool (Core Book p.97). Needs a crawler. */
  scrapCrawlerLot: (lotId: string) => Promise<CargoTransferResult>
  /** Undo a break-down: the part back in the bay, its Scrap out of the pool. */
  unscrapCrawlerLot: (lot: CargoLot) => Promise<CargoTransferResult>
}

/**
 * `storeState.transfer` REJECTS when a patch fails its Zod parse, so an awaited
 * call that is not guarded escapes as an unhandled rejection and the caller sees
 * nothing happen. Fold that into the ordinary refusal channel instead, so every
 * failure reaches the UI as an `{ ok: false, reason }` it already knows how to
 * report.
 */
async function commitUpdates(
  run: () => Promise<unknown>,
  result: CargoTransferResult
): Promise<CargoTransferResult> {
  try {
    await run()
    return result
  } catch (error) {
    return {
      ok: false,
      reason: failureMessage(error, libCargoCopy('changeNotSaved')),
    }
  }
}

export function useCargo({
  pilotAbilities,
  mech,
  crawler,
  store = useUnits,
  readOnly = false,
  crawlerReadOnly = false,
  meta = LIVE_SHEET_MANUAL,
}: UseCargoOptions): UseCargoResult {
  const storeState = store()
  const crawlerLocked = crawlerReadOnly ? CRAWLER_KEPT_BY_MEDIATOR : null

  const state: CargoBoundaryState = {
    carrierLots: mech?.cargoLots ?? [],
    carrierCargoCap: mech ? mechMaxCargo(mech, undefined, { abilities: pilotAbilities }) : 0,
    depotLots: crawler?.cargoLots ?? [],
    scrapPool: crawler?.scrapPool ?? {},
  }

  /** Both sides as the store holds them now, not as this render saw them. */
  function freshState(): CargoBoundaryState {
    const freshMech = (mech && storeState.get('mech', mech.id)) ?? mech
    const freshCrawler = (crawler && storeState.get('crawler', crawler.id)) ?? crawler
    return {
      carrierLots: freshMech?.cargoLots ?? [],
      carrierCargoCap: freshMech
        ? mechMaxCargo(freshMech, undefined, { abilities: pilotAbilities })
        : 0,
      depotLots: freshCrawler?.cargoLots ?? [],
      scrapPool: freshCrawler?.scrapPool ?? {},
    }
  }

  async function dispatch(
    action: CargoTransferAction,
    from: CargoBoundaryState = state
  ): Promise<CargoTransferResult> {
    if (readOnly) return { ok: false, reason: libCargoCopy('sheetIsReadOnly') }
    if (!mech)
      return {
        ok: false,
        reason: libCargoCopy('noMechToTransfer'),
      }
    if (!crawler) {
      return {
        ok: false,
        reason: libCargoCopy('noCrawlerToTransfer'),
      }
    }
    if (crawlerLocked !== null) return { ok: false, reason: crawlerLocked }

    const result = cargoTransfer(from, action)
    if (!result.ok) return result

    // Both sides of the boundary commit together, in one server mutation, so a
    // refusal or a crash between two sequential writes cannot vanish or
    // duplicate the moved lot.
    const updates: Parameters<typeof storeState.transfer>[0]['updates'] = []
    if (result.changed.carrier) {
      updates.push({ type: 'mech', id: mech.id, patch: { cargoLots: result.state.carrierLots } })
    }
    if (result.changed.depot) {
      updates.push({
        type: 'crawler',
        id: crawler.id,
        patch: { cargoLots: result.state.depotLots, scrapPool: result.state.scrapPool },
      })
    }
    if (updates.length === 0) return result
    return commitUpdates(() => storeState.transfer({ updates }, meta), result)
  }

  // Mech-hold-local edits: the mech's own cargo hold is its own container, so
  // add/discard require only a docked mech — no crawler boundary. Persists the
  // mech side alone.
  async function dispatchMechLocal(action: CargoTransferAction): Promise<CargoTransferResult> {
    if (readOnly) return { ok: false, reason: libCargoCopy('sheetIsReadOnly') }
    if (!mech) {
      return { ok: false, reason: libCargoCopy('noMechToStoreCargoIn') }
    }

    // Reduce against a FRESH read, not the render-time `state` snapshot. These
    // are per-lot buttons on a list, so two clicks can land before the store
    // round-trip re-renders; both would otherwise compute from the same base
    // array and the second write would resurrect the lot the first removed.
    // Same fix the sheet controls already use (`freshEntity`).
    const freshMech = storeState.get('mech', mech.id) ?? mech
    const result = cargoTransfer(
      {
        ...state,
        carrierLots: freshMech.cargoLots ?? [],
        carrierCargoCap: mechMaxCargo(freshMech, undefined, { abilities: pilotAbilities }),
      },
      action
    )
    if (!result.ok) return result

    if (!result.changed.carrier) return result
    return commitUpdates(
      () =>
        storeState.transfer(
          {
            updates: [
              { type: 'mech', id: mech.id, patch: { cargoLots: result.state.carrierLots } },
            ],
          },
          meta
        ),
      result
    )
  }

  // Crawler-bay-local edits: the Storage Bay is its own container, so add/discard
  // require only a linked crawler — no docked mech. Persists the crawler side
  // alone: its lots, and the pool, which Scrap added here goes into (r5 B3).
  async function dispatchCrawlerLocal(action: CargoTransferAction): Promise<CargoTransferResult> {
    if (readOnly) return { ok: false, reason: libCargoCopy('sheetIsReadOnly') }
    if (!crawler) {
      return { ok: false, reason: libCargoCopy('noCrawlerToStoreCargoIn') }
    }
    if (crawlerLocked !== null) return { ok: false, reason: crawlerLocked }

    // Fresh read before reducing — see `dispatchMechLocal`. The Storage Bay's
    // per-lot Unstow has the same double-click hazard.
    const freshCrawler = storeState.get('crawler', crawler.id) ?? crawler
    const from = {
      ...state,
      depotLots: freshCrawler.cargoLots ?? [],
      scrapPool: freshCrawler.scrapPool ?? {},
    }
    const result = cargoTransfer(from, action)
    if (!result.ok) return result

    if (!result.changed.depot) return result
    return commitUpdates(
      () =>
        storeState.transfer(
          {
            updates: [
              {
                type: 'crawler',
                id: crawler.id,
                patch:
                  result.state.scrapPool === from.scrapPool
                    ? { cargoLots: result.state.depotLots }
                    : { cargoLots: result.state.depotLots, scrapPool: result.state.scrapPool },
              },
            ],
          },
          meta
        ),
      result
    )
  }

  return {
    state,
    crawlerLocked,
    usage: carrierCargoUsage(state.carrierLots, state.carrierCargoCap),
    poolBucket: (tl) => scrapPoolBucket(state.scrapPool, tl),
    stow: (lotId) => dispatch({ type: 'stow', lotId }),
    // Pressed from a toast, after the stow re-rendered nothing it holds: a fresh read.
    takeBack: (lot) => dispatch(unstowAction(lot), freshState()),
    carrierId: mech?.id ?? null,
    load: (lotId, qty) => dispatch({ type: 'load', lotId, qty }),
    withdrawScrap: (tl, qty) => dispatch({ type: 'withdraw-scrap', tl, qty }),
    addMechLot: (lot) => dispatchMechLocal({ type: 'add-carrier-lot', lot }),
    removeMechLot: (lotId, qty) => dispatchMechLocal({ type: 'remove-carrier-lot', lotId, qty }),
    addCrawlerLot: (lot) => dispatchCrawlerLocal({ type: 'add-depot-lot', lot }),
    removeCrawlerLot: (lotId, qty) =>
      dispatchCrawlerLocal({ type: 'remove-depot-lot', lotId, qty }),
    scrapCrawlerLot: (lotId) => dispatchCrawlerLocal({ type: 'scrap-depot-lot', lotId }),
    unscrapCrawlerLot: (lot) => dispatchCrawlerLocal({ type: 'unscrap-depot-lot', lot }),
  }
}
