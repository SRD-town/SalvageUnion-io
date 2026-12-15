# ADR-069: A Game Can Be Run on Kith

Decided 2026-12-15 by Jrvs ("Link and panel first", for Kith's phase 12,
managed tables): a Game links to a table run on [Kith](https://kith.town), the
campaign hub, and shows it. Each site keeps its own roster.

- **Amends** [ADR-067](067-game-prep.md) §3: the Organiser's settings gain the
  Kith table.

### 1. The link

A Game names at most one Kith table, by its campaign id (the Game room's
`kith_campaign_id`, step 9). The Organiser sets it in Game settings by pasting
the table's kith.town address, and clears it by leaving the field blank
(`games.linkKith`). The Worker asks Kith, through the `KITH` service binding
(KithGateway, as the Organiser's Discord id), that the Organiser runs that
table before the room stores it. Kith is never asked to change the Game.

### 2. What it shows

Under the roster, a linked Game shows Kith's panel (`st-managed-panel`): the
table's name linking to it on Kith, when it next plays, and how many said in,
maybe and out. A member with a seat at the Kith table answers that session
there (`games.kithAnswer`), which Kith records as their own. An unlinked
Game shows its Organiser, where Kith is bound, one line inviting them to run
it on Kith (`st-managed-by`). The panel reads Kith once per linked table and
again from each answer, not on every room change, and keeps the last table
Kith gave while it is away.

### 3. Kith is optional

The Game's roster, invites, Mediator, sessions and play are this site's,
unchanged. Kith keeps only its own schedule and answers. Unbound, unreachable
or answering nothing, Kith's panel is left out and the Game plays on as
before (`managedTable` answers null). Kith never writes a Game's roster;
whether it ever should is a later decision.
