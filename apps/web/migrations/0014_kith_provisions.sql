-- A Game Kith asked this site to make for a Mediator (ADR-070 §6,
-- src/worker/shared/kithSite.ts): one per person and Kith table. Its Game id is
-- chosen before the Game is made, so a call that failed partway, asked again,
-- makes that same Game, and two calls at once make one. Gone with its Game
-- (roomRows.ts) or the person's account (accountDeletion.ts).
create table kith_provisions (
  discord_id text not null,
  kith_campaign_id text not null,
  game_id text not null,
  made_at integer not null,
  -- When its Kith link was written: until then a call again finishes it; after,
  -- the link is the Mediator's own to change.
  linked_at integer,
  primary key (discord_id, kith_campaign_id)
);
