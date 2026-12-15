-- A Game run on Kith (ADR-070): the Kith campaign its Mediator linked it to,
-- read through Kith's gateway. One Kith campaign per Game; clearing the link
-- deletes the row, and the Game's own rows going takes it with them.
create table kith_links (
  game_id text primary key,
  kith_campaign_id text not null,
  linked_at integer not null
);

