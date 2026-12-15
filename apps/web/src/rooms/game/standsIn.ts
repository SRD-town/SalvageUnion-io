import type { GameStore, UnitRow } from './store'

/**
 * A Mediator standing in for a player who is away (ADR-069): who may, and
 * how the table is told.
 */

/**
 * Whether `actor` plays `unit` standing in for its player: a Mediator, a
 * pilot or mech assigned to another member, and that member not at the table
 * (`here`, the room's sockets). Never while the room has not said who is here.
 */
export function standsIn(
  store: GameStore,
  /** Asked last: the room reads every socket to answer. */
  here: () => ReadonlySet<string> | null,
  actor: string,
  unit: Pick<UnitRow, 'kind' | 'ownerId'>
): boolean {
  if (unit.kind !== 'pilot' && unit.kind !== 'mech') return false
  if (unit.ownerId === null || unit.ownerId === actor) return false
  if (store.member(actor)?.mediator !== true || store.member(unit.ownerId) === null) return false
  const present = here()
  return present !== null && !present.has(unit.ownerId)
}
