/**
 * A Game room's tables: one Durable Object per Game holds everything
 * the Game holds.
 *
 * - `game`: the one row naming it, its primary crawler (ADR-037), and when
 *   its Mediator began ending it.
 * - `members`: the roster and roles (ADR-030 §3), with the name and avatar a
 *   roster shows, refreshed by the member's account room.
 * - `invites`: the Game's invite codes; the newest open one is its URL.
 * - `units`: its pilots, mechs, crawlers and built NPCs, each a snapshot at
 *   `head_seq` (ADR-063). `owner_id` is the member it is assigned to, null
 *   for an unassigned unit or a crawler (communal, ADR-030 §5). `lease_id` is
 *   set while the unit is on its way out (`handoff.ts`).
 * - `ops`: every unit's op log, applied, proposed and declined.
 * - `links`: the assignments between units (ADR-037, ADR-044).
 * - `seats`: each pilot's play state (ADR-038 §2).
 * - `downtime_run`: the Game's Downtime, while one runs.
 * - `tray` and `running_encounter`: the Mediator's Opposition and the
 *   encounter being run, read by nobody else (ADR-059 §4).
 * - `leases`: handoffs in and out, so each is accepted once and refused for good.
 * - `imports`: written by nothing now; a table is never dropped from a room.
 *
 * Presence is not stored; the Scene, salvage area, ledger and Safety
 * Protocols are step 3's, the roll and alert feed step 4's.
 */
/** Step 1 of `GAME_ROOM` (`../schemas.ts`). */
export const GAME_ROOM_TABLES: readonly string[] = [
  `create table game (
        id integer primary key check (id = 1),
        game_id text not null,
        name text not null,
        template_origin text,
        primary_crawler_id text,
        created_at integer not null,
        disbanding_at integer
      )`,
  `create table members (
        user_id text primary key,
        mediator integer not null,
        organizer integer not null,
        joined_at integer not null,
        display_name text,
        avatar_url text
      )`,
  `create table invites (
        code text primary key,
        created_by text not null,
        created_at integer not null,
        revoked_at integer
      )`,
  `create table units (
        id text primary key,
        kind text not null,
        owner_id text,
        body text not null,
        head_seq integer not null,
        field_seqs text not null,
        public_read integer not null default 0,
        created_at integer not null,
        updated_at integer not null,
        lease_id text
      )`,
  'create index units_owner on units (owner_id)',
  `create table ops (
        id text primary key,
        unit_id text not null,
        seq integer,
        base_seq integer,
        author text not null,
        at integer not null,
        kind text not null,
        source text not null,
        state text not null,
        patch text not null,
        unset text,
        before text,
        reason text,
        superseded_by text
      )`,
  'create index ops_unit_seq on ops (unit_id, seq)',
  'create index ops_state_unit on ops (state, unit_id)',
  `create table links (
        type text not null,
        from_id text not null,
        to_id text not null,
        slot_key text not null default '',
        slot text,
        primary key (type, from_id, to_id, slot_key)
      )`,
  'create index links_to on links (to_id)',
  `create table seats (
        pilot_id text primary key,
        mount text not null,
        range_band text not null,
        active_effects text not null,
        resolving text,
        ejected integer not null default 0,
        updated_at integer not null
      )`,
  `create table downtime_run (
        id integer primary key check (id = 1),
        run_id text not null,
        step_index integer not null,
        started_at integer not null,
        completed_by text not null,
        upkeep_spent integer not null
      )`,
  `create table tray (
        id text primary key,
        body text not null,
        added_at integer not null
      )`,
  `create table running_encounter (
        id integer primary key check (id = 1),
        body text not null
      )`,
  `create table leases (
        lease_id text primary key,
        unit_id text not null,
        direction text not null,
        state text not null,
        peer text not null,
        at integer not null
      )`,
  `create table imports (
        source text primary key,
        imported_at integer not null
      )`,
]

/**
 * Step 2 of `GAME_ROOM`: when each link was drawn and each tray NPC last
 * changed, which the socket's links and records carry (`../protocol.ts`).
 */
export const GAME_ROOM_STAMPS: readonly string[] = [
  'alter table links add column created_at integer not null default 0',
  'alter table tray add column updated_at integer not null default 0',
]

/**
 * Step 5 of `GAME_ROOM`: whether a running Downtime's Nanites were processed.
 * No longer read, as `upkeep_spent` is not: each is an op (`../downtime.ts` `claimed`).
 */
export const GAME_ROOM_NANITES: readonly string[] = [
  'alter table downtime_run add column nanites_spent integer not null default 0',
]

/**
 * Step 6 of `GAME_ROOM`: the group session (`session.ts`), at most one row,
 * there only while the Mediator has one running.
 */
export const GAME_ROOM_SESSION: readonly string[] = [
  `create table session (
        id integer primary key check (id = 1),
        started_at integer not null,
        started_by text not null
      )`,
]

/**
 * Step 7 of `GAME_ROOM` (ADR-067 §3-4): the Game's description, shown on its
 * invite, and its Mediator's plan (`plan.ts`), at most one row.
 */
export const GAME_ROOM_PREP: readonly string[] = [
  'alter table game add column description text',
  `create table plan (
        id integer primary key check (id = 1),
        body text not null,
        updated_at integer not null
      )`,
]

/**
 * Step 8 of `GAME_ROOM` (r7 D8, ADR-030 §4 as amended): what a wreck's
 * salvage proposal offers the crew, by its op's id (`SalvageOffer`): the band,
 * the wreck's parts and the Mediator's pick. Only such a proposal has a row.
 */
export const GAME_ROOM_SALVAGE_OFFERS: readonly string[] = [
  `create table salvage_offers (
        op_id text primary key,
        body text not null
      )`,
]

/**
 * Step 9 of `GAME_ROOM` (Jrvs, Dec 16: a Game has a GM and players, nothing
 * between): the Organiser role is retired. A Game nobody mediates makes its
 * Organiser its Mediator, who already ran its table; a Game with a Mediator
 * keeps them, and its Organiser plays on in their seat. The `organizer`
 * column stays, as every column does, and nothing reads it again.
 */
export const GAME_ROOM_ONE_GM: readonly string[] = [
  `update members set mediator = 1
     where organizer = 1 and not exists (select 1 from members where mediator = 1)`,
]

/**
 * Step 3 of `GAME_ROOM`: what the table plays under, beside its units.
 *
 * - `scene`: the Scene's conditions and the hours passed under them.
 * - `salvage_area`: the area the table is salvaging, at most one.
 * - `ledger` and `boundaries`: the retired Factions and Jobs and the Out of
 *   Bounds and Off Camera lists, written and read by nothing now; a table is
 *   never dropped from a room.
 * - `stop_sign`: the Safety Protocols. Who showed the Stop Sign is kept so
 *   they can take it back, and never shown.
 */
export const GAME_ROOM_TABLE_STATE: readonly string[] = [
  `create table scene (
        id integer primary key check (id = 1),
        conditions text not null,
        hours integer not null,
        updated_at integer not null
      )`,
  `create table salvage_area (
        id integer primary key check (id = 1),
        name text not null,
        tech_level integer not null,
        supply integer not null,
        updated_at integer not null
      )`,
  `create table ledger (
        id integer primary key check (id = 1),
        body text not null,
        updated_at integer not null
      )`,
  `create table boundaries (
        id text primary key,
        kind text not null,
        text text not null,
        added_by text not null,
        added_at integer not null
      )`,
  'create index boundaries_added on boundaries (added_at)',
  `create table stop_sign (
        id integer primary key check (id = 1),
        shown_by text,
        shown_at integer,
        post_to_channel integer not null default 0,
        posted_at integer,
        updated_at integer not null
      )`,
]

/**
 * Step 4 of `GAME_ROOM`: the table's own Change Log, what changes no unit
 * (ADR-063 §7): Play's rolls (`field` 'roll') and the
 * Mediator's alerts ('alert'). A unit's change is its op, in `ops`.
 */
export const GAME_ROOM_CHANGE_LOG: readonly string[] = [
  `create table change_log (
        id text primary key,
        field text not null,
        after text,
        source text not null,
        actor_id text,
        ts integer not null
      )`,
  'create index change_log_field on change_log (field, ts)',
]
