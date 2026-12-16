-- A member's seat at a Kith table, answered by Kith.town (ADR-070, kith.md §8):
-- Kith seated them (at their join, by Kith's own seat, or as they opened the
-- Game while Kith hid the table) or refused them (removed there, full). Opening
-- the Game asks Kith for a seat only where no answer is kept for that table, so
-- a player who left the table on Kith.town (their record there stays) is never
-- put back by a page view, and a refused one is not asked on every view. A
-- join here always asks. Kept per Kith table, so a new link asks again; the
-- Game's, dropped when the Game ends.
create table kith_seat_asks (
  game_id text not null,
  discord_id text not null,
  kith_campaign_id text not null,
  answered_at integer not null,
  primary key (game_id, discord_id, kith_campaign_id)
);
