-- A Game made here alone that Kith linked to the table it made for it from
-- this site's record, once its Mediator first signed in to Kith (ADR-070 §7,
-- src/worker/shared/kithSite.ts `adopt`). One per Game and per Kith table:
-- adopting is done once, so an unlink since holds. Gone with its Game
-- (roomRows.ts) or the person's account (accountDeletion.ts).
create table kith_adoptions (
  game_id text primary key,
  kith_campaign_id text not null unique,
  discord_id text not null,
  adopted_at integer not null,
  -- 1 once its channel was bound (or needed none): a call cut off before that
  -- finishes it when asked again.
  bound integer not null default 0
);
