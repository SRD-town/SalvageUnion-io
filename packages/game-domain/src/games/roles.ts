/**
 * A Game's roles, as pure predicates (ADR-030 §3).
 *
 * Every member is a Player or a Mediator, the Game's GM, and nothing else
 * (Jrvs, Dec 16: every Kith.town site has only GM and player). The Mediator
 * runs the table and keeps the Game: its invites, members, settings and
 * deletion. Both ends read these answers: the Game room authorizes with them
 * and the Game surface hides what the server would refuse
 * (`src/lib/games/gameRoster.ts`). One copy here means the two cannot disagree.
 *
 * Pure: no rooms, no React. The server reads the roster from the database and
 * hands these functions plain flags.
 */

/** A member's role flag, as a `memberships` row stores it. */
export type RoleFlags = { mediator: boolean }

/** Whether anybody in this roster mediates. */
export function hasMediator(members: readonly RoleFlags[]): boolean {
  return members.some((m) => m.mediator)
}

/** Whether this member runs the table: the Game's Mediator. */
export function runsTable(member: RoleFlags): boolean {
  return member.mediator
}
