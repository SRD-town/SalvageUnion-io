-- A Game its Mediator took off Kith.town (ADR-070): Kith never links it again
-- on its own (`KithSite.adopt`, `setUpNewGame`). Kept with the Game, not the
-- person, so a handover or a deleted account leaves the choice standing; it
-- goes when the Game ends (roomRows.ts).
create table kith_unlinked (
  game_id text primary key,
  unlinked_at integer not null
);
