import { isNumericTechLevel } from 'salvageunion-reference/rules'
/**
 * cargoTransfer — the single pure reducer for cargo crossing the CARRIER⇄DEPOT
 * boundary: one reducer over both lot lists plus the depot scrap pool;
 * `useCargo` wraps it and persists through the stores.
 *
 * CARRIER and DEPOT, not "mech" and "crawler". The two sides are a *capped*
 * hold and an *unlimited* one, and nothing in the arithmetic below cares which
 * entity owns either. That mattered once partners arrived: a partner "uses the
 * same rules as Mechs" (Core Book, at all four partner entries) and carries a
 * real `cargoCapacity` — Survey Drone 1, Mecha Companion 3, Sestra Drone 3 — so
 * it is a capped carrier in exactly the sense this reducer already meant. The
 * fields were renamed rather than the partner being passed through a field
 * called `mechLots`, which would have been a lie that outlived whoever wrote it.
 *
 * (The crawler Storage Bay remains the only depot; the book's Load action also
 * permits carrier→carrier handoff, which this reducer does not yet model.)
 *
 * Transfer rules:
 * - **Stow (carrier → depot):** always whole-lot (the depot hold is
 *   unlimited); the lot is prepended to the depot list.
 * - **Load (depot → carrier):** cap-checked against the carrier's free slots.
 *   Unit lots move whole-or-not. Bulk lots split: the moved portion mints a
 *   NEW lot (fresh id) on the carrier and the source is decremented or removed.
 * - **Over-capacity is enforced on inbound transfers only** — existing
 *   over-capacity is displayed honestly (red pips), never clamped away.
 *
 * Scrap (rules-major): SCRAP-cat lots crossing the
 * crawler boundary deposit/withdraw the matching TL pool bucket —
 * - Stowing a SCRAP lot converts it INTO the pool (`scrapPool.tl{n} += qty`);
 *   it does not appear as a crawler cargo lot.
 * - `withdraw-scrap` moves pool scrap back onto the mech as a bulk SCRAP lot
 *   (1 slot per scrap), merging into an existing same-TL bulk lot when one
 *   exists. The withdrawn quantity clamps to both the bucket and the mech's
 *   free slots (partial-fill 'Load N' semantics).
 * - A stray SCRAP lot sitting in the crawler HOLD (legacy/imported data only
 *   — stow never creates one) loads like any other lot, with no pool
 *   interaction: it never entered the pool, so nothing is withdrawn.
 */

import type { CargoLot } from 'game-domain/schemas/cargoLot'
import { makeScrapLot, totalLotUnits } from 'game-domain/schemas/cargoLot'
import type { ScrapPool } from 'game-domain/schemas/crawler'
import { libCargoCopy } from '../../messages/lib-cargo'

export type CargoBoundaryState = {
  /** Lots in the carrier's hold — a mech's, or a partner's. */
  carrierLots: CargoLot[]
  /** Carrier cargo capacity (derived: chassis/stat-block stat + modifier). */
  carrierCargoCap: number
  /** Lots in the depot hold (the crawler Storage Bay — unlimited). */
  depotLots: CargoLot[]
  /** The depot's shared TL-bucketed scrap pool. */
  scrapPool: ScrapPool
}

export type CargoTransferAction =
  | { type: 'stow'; lotId: string }
  | { type: 'load'; lotId: string; qty?: number }
  | { type: 'withdraw-scrap'; tl: number; qty: number }
  // Mech-hold-local edits — NO crawler required. A mech's cargo hold is its own
  // container (distinct from the crawler's Storage Bay), so cargo can be added
  // to / discarded from it whether or not a crawler is linked.
  | { type: 'add-carrier-lot'; lot: CargoLot }
  // `qty`: part of a stack (r4 E10); absent, the whole lot.
  | { type: 'remove-carrier-lot'; lotId: string; qty?: number | undefined }
  // Crawler-bay-local edits — NO docked mech required. The Storage Bay is its
  // own container too, so cargo can be added to / discarded from it whether or
  // not a mech is docked.
  | { type: 'add-depot-lot'; lot: CargoLot }
  // `qty`: part of a stack (r5 B4); absent, the whole lot.
  | { type: 'remove-depot-lot'; lotId: string; qty?: number | undefined }
  // Break a stowed part down into its Salvage Value in Scrap of its Tech Level
  // (Core Book p.97), into the pool; and its Undo, which takes that Scrap back.
  | { type: 'scrap-depot-lot'; lotId: string }
  | { type: 'unscrap-depot-lot'; lot: CargoLot }

type CargoTransferOk = {
  ok: true
  state: CargoBoundaryState
  /** Which sides changed — lets the persistence layer write only what moved. */
  changed: { carrier: boolean; depot: boolean }
  /** Quantity actually moved (bulk loads / scrap withdrawals may be partial). */
  moved?: number
}

type CargoTransferError = { ok: false; reason: string }

export type CargoTransferResult = CargoTransferOk | CargoTransferError

/** Carrier hold usage. `over` is display truth — over-capacity is never clamped. */
export type CargoUsage = {
  used: number
  cap: number
  /** Free inbound slots (floored at 0). */
  free: number
  over: boolean
}

export function carrierCargoUsage(
  lots: ReadonlyArray<Pick<CargoLot, 'units'>>,
  cap: number
): CargoUsage {
  const used = totalLotUnits(lots)
  return { used, cap, free: Math.max(0, cap - used), over: used > cap }
}

type ScrapTlKey = 'tl1' | 'tl2' | 'tl3' | 'tl4' | 'tl5' | 'tl6'

function scrapTlKey(tl: number): ScrapTlKey | null {
  return isNumericTechLevel(tl) ? `tl${tl}` : null
}

/** Read a TL bucket from the pool. Absent buckets read as 0 (schema contract). */
export function scrapPoolBucket(pool: ScrapPool, tl: number): number {
  const key = scrapTlKey(tl)
  return key === null ? 0 : (pool[key] ?? 0)
}

/** Return a new pool with `delta` applied to the TL bucket (floored at 0). */
export function addToScrapPool(pool: ScrapPool, tl: number, delta: number): ScrapPool {
  const key = scrapTlKey(tl)
  if (key === null) return pool
  return { ...pool, [key]: Math.max(0, (pool[key] ?? 0) + delta) }
}

/**
 * The scrap quantity a SCRAP lot carries. Bulk scrap lots store it in `qty`
 * (= `units`: 1 slot per scrap on a mech); unit lots fall back to `units`.
 */
function scrapQtyOf(lot: CargoLot): number {
  return lot.qty ?? lot.units
}

/** Per-item slot cost of a bulk lot (≥1; non-bulk lots cost their full units). */
export function perUnitCost(lot: CargoLot): number {
  if (lot.kind !== 'bulk' || lot.qty === undefined || lot.qty <= 0) return lot.units
  return Math.max(1, Math.round(lot.units / lot.qty))
}

/** Whether a lot splits on load: a bulk lot with a quantity. Anything else moves whole. */
function isSplittable(lot: CargoLot): lot is CargoLot & { qty: number } {
  return lot.kind === 'bulk' && lot.qty !== undefined
}

/**
 * How much of a crawler-hold lot fits in `free` mech-hold slots: for a bulk
 * lot, the items that fit (a partial load), never more than it holds; for a
 * unit lot, which moves whole-or-not, 1 when it fits and 0 when it does not.
 */
export function loadableQty(lot: CargoLot, free: number): number {
  if (!isSplittable(lot)) return lot.units <= free ? 1 : 0
  return Math.max(0, Math.min(lot.qty, Math.floor(free / perUnitCost(lot))))
}

/**
 * The single reducer over both holds + the scrap pool. Pure: returns a new
 * state (sharing unchanged arrays) or a refusal with an honest reason — it
 * never throws and never mutates its input.
 */
export function cargoTransfer(
  state: CargoBoundaryState,
  action: CargoTransferAction
): CargoTransferResult {
  switch (action.type) {
    case 'stow':
      return stow(state, action.lotId)
    case 'load':
      return load(state, action.lotId, action.qty)
    case 'withdraw-scrap':
      return withdrawScrap(state, action.tl, action.qty)
    case 'add-carrier-lot':
      return addCarrierLot(state, action.lot)
    case 'remove-carrier-lot':
      return removeCarrierLot(state, action.lotId, action.qty)
    case 'add-depot-lot':
      return addDepotLot(state, action.lot)
    case 'remove-depot-lot':
      return removeDepotLot(state, action.lotId, action.qty)
    case 'scrap-depot-lot':
      return scrapDepotLot(state, action.lotId)
    case 'unscrap-depot-lot':
      return unscrapDepotLot(state, action.lot)
  }
}

/**
 * Add a lot directly to the mech hold (no crawler boundary). Over-capacity is
 * NOT enforced here — the hold displays overflow honestly (red pips); manual
 * hold entries are record-keeping, matching how wizard/pattern cargo can seed a
 * hold above cap. Prepended so the newest lot reads first, mirroring load/stow.
 */
function addCarrierLot(state: CargoBoundaryState, lot: CargoLot): CargoTransferResult {
  // Part of a stack coming back (an Unload's Undo) rejoins the lot it left.
  // So does Scrap of a Tech Level the hold already carries: one row a Tech Level (r5 B3).
  const held =
    state.carrierLots.find((l) => l.id === lot.id) ??
    (lot.cat === 'SCRAP' && lot.kind === 'bulk'
      ? state.carrierLots.find((l) => l.cat === 'SCRAP' && l.kind === 'bulk' && l.tl === lot.tl)
      : undefined)
  if (held && isSplittable(held) && isSplittable(lot)) {
    return {
      ok: true,
      state: {
        ...state,
        carrierLots: state.carrierLots.map((l) =>
          l === held ? { ...held, qty: held.qty + lot.qty, units: held.units + lot.units } : l
        ),
      },
      changed: { carrier: true, depot: false },
    }
  }
  return {
    ok: true,
    state: { ...state, carrierLots: [lot, ...state.carrierLots] },
    changed: { carrier: true, depot: false },
  }
}

/** Remove (discard) a lot from the mech hold entirely — no crawler required. */
function removeCarrierLot(
  state: CargoBoundaryState,
  lotId: string,
  qty?: number
): CargoTransferResult {
  const lot = state.carrierLots.find((l) => l.id === lotId)
  if (!lot) {
    return { ok: false, reason: libCargoCopy('lotNotInMechHold', { id: lotId }) }
  }
  // Part of a stack (r4 E10): the lot stays, that many lighter.
  if (qty !== undefined && isSplittable(lot) && qty > 0 && qty < lot.qty) {
    const gone = qty * perUnitCost(lot)
    return {
      ok: true,
      state: {
        ...state,
        carrierLots: state.carrierLots.map((l) =>
          l === lot ? { ...lot, qty: lot.qty - qty, units: Math.max(0, lot.units - gone) } : l
        ),
      },
      changed: { carrier: true, depot: false },
      moved: qty,
    }
  }
  return {
    ok: true,
    state: { ...state, carrierLots: state.carrierLots.filter((l) => l.id !== lotId) },
    changed: { carrier: true, depot: false },
  }
}

/**
 * Add a lot directly to the crawler's Storage Bay (no mech boundary). The bay is
 * unlimited, so there is no cap check. Prepended, mirroring stow/load ordering.
 * Scrap goes into the pool, as a stowed lot's does (r5 B3): the crawler has
 * one Scrap, the one Upkeep, Trade and upgrades read.
 */
function addDepotLot(state: CargoBoundaryState, lot: CargoLot): CargoTransferResult {
  if (lot.cat === 'SCRAP' && lot.tl !== undefined) {
    return {
      ok: true,
      state: { ...state, scrapPool: addToScrapPool(state.scrapPool, lot.tl, scrapQtyOf(lot)) },
      changed: { carrier: false, depot: true },
      moved: scrapQtyOf(lot),
    }
  }
  // Part of a stack coming back (an Unstow's Undo) rejoins the lot it left.
  const held = state.depotLots.find((l) => l.id === lot.id)
  if (held && isSplittable(held) && isSplittable(lot)) {
    return {
      ok: true,
      state: {
        ...state,
        depotLots: state.depotLots.map((l) =>
          l === held ? { ...held, qty: held.qty + lot.qty, units: held.units + lot.units } : l
        ),
      },
      changed: { carrier: false, depot: true },
    }
  }
  return {
    ok: true,
    state: { ...state, depotLots: [lot, ...state.depotLots] },
    changed: { carrier: false, depot: true },
  }
}

/** Remove (discard) a lot from the crawler's Storage Bay — no mech required. */
function removeDepotLot(
  state: CargoBoundaryState,
  lotId: string,
  qty?: number
): CargoTransferResult {
  const lot = state.depotLots.find((l) => l.id === lotId)
  if (!lot) {
    return { ok: false, reason: libCargoCopy('lotNotInStorageBay', { id: lotId }) }
  }
  if (qty !== undefined && isSplittable(lot) && qty > 0 && qty < lot.qty) {
    const gone = qty * perUnitCost(lot)
    return {
      ok: true,
      state: {
        ...state,
        depotLots: state.depotLots.map((l) =>
          l === lot ? { ...lot, qty: lot.qty - qty, units: Math.max(0, lot.units - gone) } : l
        ),
      },
      changed: { carrier: false, depot: true },
      moved: qty,
    }
  }
  return {
    ok: true,
    state: { ...state, depotLots: state.depotLots.filter((l) => l.id !== lotId) },
    changed: { carrier: false, depot: true },
  }
}

/**
 * What breaking a stowed lot down yields, or null when it cannot be: a part
 * (`SYSTEM`: a Chassis, System or Module) of a known Tech Level. Breaking a
 * part down yields its Salvage Value in Scrap (Core Book p.97) of its Tech
 * Level (p.227); a part's lot is its Salvage Value in Slots (p.246), so its
 * `units` is that value.
 */
export function scrapYield(lot: CargoLot): { tl: number; count: number } | null {
  if (lot.cat !== 'SYSTEM' || lot.tl === undefined || !isNumericTechLevel(lot.tl)) return null
  if (lot.units <= 0) return null
  return { tl: lot.tl, count: lot.units }
}

/** Break a stowed part down: the lot leaves the bay, its Scrap joins the pool. */
function scrapDepotLot(state: CargoBoundaryState, lotId: string): CargoTransferResult {
  const lot = state.depotLots.find((l) => l.id === lotId)
  if (!lot) {
    return { ok: false, reason: libCargoCopy('lotNotInStorageBay', { id: lotId }) }
  }
  const scrap = scrapYield(lot)
  if (scrap === null) {
    return { ok: false, reason: libCargoCopy('cannotBreakDown', { name: lot.name }) }
  }
  return {
    ok: true,
    state: {
      ...state,
      depotLots: state.depotLots.filter((l) => l.id !== lotId),
      scrapPool: addToScrapPool(state.scrapPool, scrap.tl, scrap.count),
    },
    changed: { carrier: false, depot: true },
    moved: scrap.count,
  }
}

/**
 * Undo a break-down: the part back at the head of the bay (as any lot added
 * there is) and its Scrap out of the pool, refused once that Scrap is spent.
 */
function unscrapDepotLot(state: CargoBoundaryState, lot: CargoLot): CargoTransferResult {
  const scrap = scrapYield(lot)
  if (scrap === null) {
    return { ok: false, reason: libCargoCopy('cannotBreakDown', { name: lot.name }) }
  }
  // Already back (a second Undo): nothing more comes out of the pool.
  if (state.depotLots.some((l) => l.id === lot.id)) {
    return { ok: true, state, changed: { carrier: false, depot: false } }
  }
  if (scrapPoolBucket(state.scrapPool, scrap.tl) < scrap.count) {
    return { ok: false, reason: libCargoCopy('scrapAlreadySpent', { name: lot.name }) }
  }
  return {
    ok: true,
    state: {
      ...state,
      depotLots: [lot, ...state.depotLots.filter((l) => l.id !== lot.id)],
      scrapPool: addToScrapPool(state.scrapPool, scrap.tl, -scrap.count),
    },
    changed: { carrier: false, depot: true },
  }
}

/**
 * The move that takes a stowed lot back (r3 F1): its Scrap out of the pool
 * bucket it was deposited in, or the lot itself out of the bay.
 */
export function unstowAction(lot: CargoLot): CargoTransferAction {
  return lot.cat === 'SCRAP' && lot.tl !== undefined
    ? { type: 'withdraw-scrap', tl: lot.tl, qty: scrapQtyOf(lot) }
    : { type: 'load', lotId: lot.id }
}

function stow(state: CargoBoundaryState, lotId: string): CargoTransferResult {
  const lot = state.carrierLots.find((l) => l.id === lotId)
  if (!lot)
    return {
      ok: false,
      reason: libCargoCopy('lotNotInMechHold', { id: lotId }),
    }

  const carrierLots = state.carrierLots.filter((l) => l.id !== lotId)

  // SCRAP crossing INTO the crawler deposits the matching TL pool bucket.
  if (lot.cat === 'SCRAP' && lot.tl !== undefined) {
    return {
      ok: true,
      state: {
        ...state,
        carrierLots,
        scrapPool: addToScrapPool(state.scrapPool, lot.tl, scrapQtyOf(lot)),
      },
      changed: { carrier: true, depot: true },
      moved: scrapQtyOf(lot),
    }
  }

  return {
    ok: true,
    state: { ...state, carrierLots, depotLots: [lot, ...state.depotLots] },
    changed: { carrier: true, depot: true },
  }
}

function load(
  state: CargoBoundaryState,
  lotId: string,
  requestedQty?: number
): CargoTransferResult {
  const lot = state.depotLots.find((l) => l.id === lotId)
  if (!lot)
    return {
      ok: false,
      reason: libCargoCopy('lotNotInCrawlerHold', { id: lotId }),
    }

  const { free } = carrierCargoUsage(state.carrierLots, state.carrierCargoCap)
  if (free <= 0) return { ok: false, reason: libCargoCopy('mechHoldHasNoFreeSlots') }

  const fits = loadableQty(lot, free)

  // Unit lots move whole-or-not.
  if (!isSplittable(lot)) {
    if (fits === 0) {
      return {
        ok: false,
        reason: libCargoCopy('needsSlots', { name: lot.name, units: lot.units, free }),
      }
    }
    return {
      ok: true,
      state: {
        ...state,
        carrierLots: [lot, ...state.carrierLots],
        depotLots: state.depotLots.filter((l) => l.id !== lotId),
      },
      changed: { carrier: true, depot: true },
    }
  }

  // Bulk lots split: move = min(requested, what fits of the lot).
  const per = perUnitCost(lot)
  const moveQty = Math.min(requestedQty ?? lot.qty, fits)
  if (moveQty <= 0) {
    return {
      ok: false,
      reason: libCargoCopy('needsSlotsPerUnit', { name: lot.name, per, free }),
    }
  }

  const movedUnits = moveQty * per
  const minted: CargoLot = {
    ...lot,
    id: crypto.randomUUID(),
    qty: moveQty,
    units: movedUnits,
  }
  const remainingQty = lot.qty - moveQty
  const depotLots =
    remainingQty <= 0
      ? state.depotLots.filter((l) => l.id !== lotId)
      : state.depotLots.map((l) =>
          l.id === lotId ? { ...l, qty: remainingQty, units: l.units - movedUnits } : l
        )

  return {
    ok: true,
    state: { ...state, carrierLots: [minted, ...state.carrierLots], depotLots },
    changed: { carrier: true, depot: true },
    moved: moveQty,
  }
}

function withdrawScrap(state: CargoBoundaryState, tl: number, qty: number): CargoTransferResult {
  if (scrapTlKey(tl) === null) {
    return { ok: false, reason: libCargoCopy('notAScrapTechLevel', { tl }) }
  }
  if (qty <= 0) return { ok: false, reason: libCargoCopy('nothingToWithdraw') }

  const available = scrapPoolBucket(state.scrapPool, tl)
  if (available <= 0) {
    return { ok: false, reason: libCargoCopy('scrapBucketIsEmpty', { tl }) }
  }

  const { free } = carrierCargoUsage(state.carrierLots, state.carrierCargoCap)
  if (free <= 0) return { ok: false, reason: libCargoCopy('mechHoldHasNoFreeSlots') }

  // 1 slot per scrap — partial-fill to whatever both the bucket and cap allow.
  const moveQty = Math.min(qty, available, free)

  // Merge into an existing same-TL bulk SCRAP lot so repeated withdrawals
  // don't proliferate lots; mint a fresh one otherwise.
  const existing = state.carrierLots.find(
    (l) => l.cat === 'SCRAP' && l.kind === 'bulk' && l.tl === tl
  )
  const carrierLots = existing
    ? state.carrierLots.map((l) =>
        l.id === existing.id ? { ...l, qty: (l.qty ?? 0) + moveQty, units: l.units + moveQty } : l
      )
    : [makeScrapLot(tl, moveQty), ...state.carrierLots]

  return {
    ok: true,
    state: {
      ...state,
      carrierLots,
      scrapPool: addToScrapPool(state.scrapPool, tl, -moveQty),
    },
    changed: { carrier: true, depot: true },
    moved: moveQty,
  }
}
