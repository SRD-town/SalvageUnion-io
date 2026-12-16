# ADR-030: Accounts, Games, and a Server of Record

The governing decision for identity, ownership and sharing. Operations:
[deployments](../ARCHITECTURE.md#deployments), [environment](../ARCHITECTURE.md#worker-env)
and the `site-ops` skill. Amended by [ADR-051](051-play-mode.md): a pilot on a
Shelf has a seat too, seats carry presence, and a Game can bind a Discord
channel (`channelBindings`). Amended by [ADR-052](052-build-assets-play-games.md):
Build's Hangar lists what a player owns; a Game's page and joining are Play's.
Amended by [ADR-055](055-crew-assets-assign.md): in a Game a pilot or mech is
**assigned** to a member, never claimed (§2, §4–6). Amended by
[ADR-063](063-typed-ops-are-the-write.md): a proposal is an op in `proposed`
state (§4). Superseded in part by
[ADR-064](064-cloudflare-rooms.md): Cloudflare rooms, not Convex, are the
server of record from 4.5.0 (§1).

## 1. Identity and the storage modes

Accounts are **Discord OAuth and nothing else**: the audience lives there, and
the bot becomes a first-class authenticated client.

**Convex is the server of record.** A signed-in client reads through reactive
subscriptions (the live table is the point) and writes to Convex; nothing is
kept on the device but a copy of the player's own rows and the edits they
made to them offline ([device copy](../ARCHITECTURE.md#device-copy), ADR-063).
Signed out, nothing persists (ADR-034). The four modes (Solo, Connected,
Disconnected, Outdated) are
[`.claude/rules/app-data-access.md`](../../.claude/rules/app-data-access.md);
every surface must be legible in all of them.

Offline, Game-wide writes are **blocked, not queued**. An edit to the
player's own pilot, mech or NPC waits in an outbox and the server decides it
on reconnect, declining what no longer fits (ADR-063 decision 9): a unit has
one writer (ADR-055), so there is nothing to merge.

## 2. Containers: Games and Shelves

A **Game** is the shared container (campaign, group and workspace in one). A
**Shelf** is a per-account home for entities not in play: no Mediator, no
invites, no crew, synced across devices.

An entity is in exactly one container, encoded as two nullable columns:

| `gameId` | `ownerId` | State                                                  |
| -------- | --------- | ------------------------------------------------------ |
| set      | set       | assigned to that member, in play                       |
| set      | null      | **unassigned**, awaiting assignment (communal for a crawler) |
| null     | set       | on the owner's shelf                                   |
| null     | null      | **invalid**: unreachable through any mutation          |

**Move and copy are different verbs.**

| Verb     | Result |
| -------- | ------ |
| **Move** | The **same** entity: same id, body and history; only `gameId` changes. |
| **Copy** | A **new** entity: new id, its name numbered past its shelf's (`Mara Voss 2`), always `gameId: null`, no relationship to the source or its Game. |

`gameId` is a single nullable column, so there is nothing to fork:
`MoveToContainerControl` re-stamps `gameId` in place and
`entities.upsertByAppId` re-homes the row. The absence of a fork mutation is
the design, not a gap.

## 3. Roles: a base role plus one modifier

Every member is a **Player** or a **Mediator**; **Organizer** is an orthogonal
administrative flag on one of them.

- **Player** — owns their own pilots and mechs. The default.
- **Mediator** — owns the world: NPCs, alerts, the Downtime phase; may also
  play a pilot. The schema permits several; the UI is built for one.
- **Organizer** — invites, membership, settings, rename, delete, transfer.
  Exactly one per Game. **Confers no authority over game content.**

Assigning ownership belongs to the Mediator and falls back to the Organizer
while a Game has no Mediator (the **table runner**), so someone can always hand
out a pilot.

**Amended 2026-12-16 (owner): the Organizer is retired.** Every Kith.town
site has a GM and players, nothing between. The **Mediator** is the Game's GM:
the table and everything the Organizer held (invites, membership, settings,
rename, delete) are theirs, and the table runner is the Mediator. A Game's
creator is its Mediator; Hand over (`setMediator`, Mediator only) appoints the
next and stands the last down, and a Game always keeps one (its last Mediator
is never stood down, cannot leave, and on deleting their account passes the
role to the longest-standing member). Where a Game had an Organizer and no
Mediator, that Organizer became its Mediator; where it had both, the Mediator
kept it and the Organizer plays on in their seat (owner's choice). The room
step `GAME_ROOM_ONE_GM` and `migrations/0016_one_gm.sql` did this; the
`organizer` columns stay and are never read. Where this ADR says Organizer
below, read Mediator.

## 4. Cross-player writes: propose, never impose

**A Mediator never writes another person's sheet.** They push a **proposal**
(its value and an optional reason, never a before); it arrives on the player's
Game page, and the player applies or declines it. Proposals persist until
answered: no expiry, **no force-apply**. A newer proposal on the same field
supersedes the older one. Alerts and cross-player writes are one mechanism.

Amended (r2 C7, C6). A Mediator may **withdraw** a proposal still awaiting its
answer (`ops.withdraw`): the op is `declined`, as a superseded one is, with
`superseded_by` holding `withdrawn` (no op has that id), so the sent list
reads Withdrawn. The proposal still stores no before; `ops.pending` serves the
player the sheet's value as it is when read (`current`, absent on a sent
row), so their notice says from and to ("HP 7 → 0"). A player who accepts one
may undo it: their own write to their own sheet, like any other. Additive and
optional: no table or column is added.

Amended (r7 D8). **A wreck's salvage is the crew's to pick.** After the
Mediator rolls Mech Salvage, their pick is a proposal: to the Game's crawler,
it is the one proposal a crawler takes, and **any member of the crew** but
the Mediator who sent it may accept it, decline it, or change it to another
pick the roll allows (`ops.accept`'s `picked`, written as its own op, the
offer reading superseded). To a crew Mech it stays its holder's to answer.
The accepted write lands on the crawler as its Mediator's (§5). What the
answer may pick from (the band, the wreck's parts, the pick) is kept by the
op's id in `salvage_offers`, a table only such a proposal has a row in.
Additive and optional: no column is added, and every other proposal is as
before. Switched by one constant (`WRECK_SALVAGE`).

**Assign, never claim** (ADR-055). Inside a Game, `ownerId` names who a
pilot or mech is **assigned** to, not who owns it: the assigned member edits
it, the rest of the crew reads it (§5), and the table runner may assign it to
any member, reassigning what somebody holds (`ownership.assign`). A player may
assign a free one to themselves (an unassigned entity is an offer to the crew;
Play's "Assign and board" does it for a spare mech), but never takes what a
crewmate holds. Its holder may always **unassign** it, and so may the table
runner (`ownership.unassign`). A member may hold any number of entities in a
Game. On the shelf `ownerId` is plain ownership, as before. Reassigning is not
a write to the sheet, so it needs no proposal.

## 5. Visibility

Every member sees every crewmate's **vitals live** and may open a crewmate's
sheet **read-only**. The Mediator's prepared opposition (`encounterNpcs`) stays
hidden. The **crawler is communal** (`ownerId: null` in a Game): read by every
member, edited only by the table runner ([ADR-038](038-dashboard-game-surface.md) §5),
writes merged per field. A public sheet ([ADR-032](032-public-read-only-sheets.md))
is the one exception.

A Game read answers empty, never an error, to a caller who is no longer a
member, and a Mediator-only read to one who no longer mediates: a Game changes
under an open page before the page hears of it (`membershipOrNull`,
`mediatorOrNull`). Writes still refuse.

## 5a. Setting the table up

- **Raising, scrapping and filling a crawler is the table runner's act.** (A
  Game is created with no Mediator, so a Mediator-strict rule would strand it.)
- **Any member may bring their pilots and mechs into a Game they belong to**,
  crawler or not. The first crawler becomes the **primary** and takes aboard
  everyone present; later arrivals are assigned to it. Moving a crawler in or
  out is the table runner's act.
- **A Game may hold several crawlers.**

A table runner arranges what the crew sails in and who holds what, and still
cannot change a number on somebody else's sheet: that is a proposal (§4).
Enforced in `convex/model/permissions.ts` (`requireTableRunner`) and
`convex/entities.ts`; mirrored, never re-decided, in
`apps/web/src/lib/games/gameRoster.ts`.

## 6. Surfaces

`/` is the Hangar (the Shelf): everything the player owns, in a Game or not, a
unit's Game a relation chip, never a filter or a place
([ADR-052](052-build-assets-play-games.md)); Patterns, NPCs and the Starter Set
are shelves of their own. A Game's page is Play's, `/play/games/:id`: its roster
in the same ontology-toned columns of Rows (`UnitRow`), then the members',
Mediator's and Organizer's sections. A shared roster adds an owner chip per row
and an **UNASSIGNED** seal that opens the Assign to me confirm; the table
runner's row menu assigns any pilot or mech to any member, and unassigns it. Every row opens its
live sheet, editable or the read-only drill-in §5 permits (`/sheet/:kind/:id`).
The Mediator's live screen is Play's Cockpit, `/play/game/:id`
([play.md](../architecture/play.md) §10), which links to the Game's page.

## Invites

One URL per Game, `/invite/:code`. Anyone signed in who opens it joins as a
player and lands on the Game's page in Play: no expiry, limit, label or
approval. The Organizer copies it (`invites.link`) and can reset it
(`invites.reset`: a new code, nobody removed). Who mediates is chosen afterwards (`games.setMediator`). Signed out,
the page previews the Game and returns with `?join=1`. The live code is the
Game's newest open standing invite row (`convex/model/invites.ts#currentInvite`).

## Deleting a Game

**Organizer only** (not the table runner). Nothing anybody built is destroyed:

| What                            | Where it lands                 |
| ------------------------------- | ------------------------------ |
| a pilot or mech with an owner    | that owner's shelf            |
| an **unassigned** pilot or mech  | the deleting Organizer's shelf |
| every **crawler**                | the deleting Organizer's shelf |

A shelved crawler takes an owner (`null`/`null` stays invalid). What goes is
the table: memberships, invites, the Opposition on the field and the soft
links, so shelved entities land unwired.

**The field goes with the Game** (amended 2026-11-22, third persona review).
The Game room used to file its Opposition in the Organiser's account room as
loose tray NPCs, so a delete left second copies of designed NPCs in the
Mediator's Kit. A fielded unit is a copy made for a fight: it ends with the
room, as the dialog says and the Organiser confirms. The NPC it was drawn from
is a unit and lands with its holder, once. Rows an earlier delete filed stay
where they are until their owner removes them: the Kit says what they are in
one line with a Remove act behind a confirm. Nothing is migrated.

**A template's untouched units are the one exception, and only when asked.**
A Game made from a template arrives with units nobody built. The delete
dialog offers "Also delete the N units it came with?", ticked when every one
of them is still as it arrived (unassigned, no op applied); ticked, those end
with the Game instead of landing on the Organizer's shelf
(`games.destroy`'s `dropTemplateUnits`). A unit somebody was handed or changed
is never among them. Nothing is stored for this: a template unit is one made
in the Game's first moment.

## The Change Log

The log is synchronized, with `actorId`, a `state` of
`applied | proposed | rejected | superseded`, and `supersededBy`. A proposal
is a log entry; applying one commits it.

## Consequences

- **The app holds PII:** account deletion, data export and a privacy note are
  requirements. Deleting an account transfers Organizer to the
  longest-standing member and removes that account's owned entities; the Game
  and its communal crawler survive.
- **Convex stores entity bodies opaquely**: every mutation Zod-parses
  (`packages/game-domain/src/schemas/`) before persisting. Never mirror the
  fields into Convex validators.
- A surface asks *whose entity is this* before asking what its mode enforces.
- Not adopted: CRDTs or offline sync, turn enforcement across players, net-new
  homebrew authoring.
