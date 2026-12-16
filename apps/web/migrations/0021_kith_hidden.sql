-- A Game whose Mediator hid its Kith.town section (ADR-070): the Game stays run
-- on Kith.town (its schedule and recaps are kept there), but its page shows
-- the section to nobody, and the Mediator a way to show it again. Kept with the
-- Game; goes when the Game ends (roomRows.ts).
create table kith_hidden (
  game_id text primary key,
  hidden_at integer not null
);
