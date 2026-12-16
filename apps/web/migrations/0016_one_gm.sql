-- A Game has a GM and players, nothing between (Jrvs, Dec 16): the Organiser
-- role is retired. Each Game room does the same to its own roster when it next
-- wakes (rooms/game/schema.ts GAME_ROOM_ONE_GM) and republishes these rows;
-- this brings the shared rows there first, so a Game nobody mediates reads
-- its Organiser as its Mediator at once. The `organizer` column stays, unread.
update memberships set mediator = 1
  where organizer = 1
    and game_id not in (select game_id from memberships where mediator = 1);
