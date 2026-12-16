-- Players a Game's Mediator removed here: Kith seating them again
-- (`KithSite.seat`, src/worker/shared/kithSite.ts) is refused, so a removal
-- made here holds. Following the Game's own invite again brings them back and
-- clears the row. Gone with its Game (roomRows.ts) or the person's account
-- (accountDeletion.ts).
create table kith_seat_removals (
  game_id text not null,
  discord_id text not null,
  removed_at integer not null,
  primary key (game_id, discord_id)
);
