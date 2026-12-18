# Kith

ADR-070, decided 2026-12-15 by Jrvs (the Kith.town conversion plan: "sites keep their
own domain, look and play data; Kith runs the schedule, the roster and the
Discord side"), as Duality Town's ADR-006 did for its live tables. Kith
(kith.town) is the campaign hub every Kith.town game site shares.

1. **The link.** A Game names at most one Kith table, by its campaign id (`kith_links`,
`migrations/0013_kith_links.sql`). It is made on its own: a Game made here
asks Kith for its side once it is saved (`setUpAfter` in `serveGameCall`, then `setUpNewGame`, Kith's
`POST /v1/site-campaigns` as the Mediator), and Kith links it back
(`KithSite.adopt`) at once, or when the Mediator first signs in to Kith.town.
Nothing is pasted, and there is no linking by hand to another table (Jrvs,
Dec 16: no paste or transfer step); a Game made on kith.town first comes here
by Kith's own provisioning (§6). A Game Kith itself asked for (`kith_provisions`) is
not asked back. It is asked after New Game answers (`waitUntil`), so New Game
never waits on Kith. It is tried twice; a Game made while Kith is away stays
off it until a later back-port run picks it up (Kith's `backport.py`). The Mediator can't
take a Game off Kith.town (Jrvs, Dec 16: every campaign is kept there); they can only hide
its section from the Game's page, for everyone, and show it again (`kith.hide`, a
`kith_hidden` row, `migrations/0021_kith_hidden.sql`). Games taken off before that
(`kith.link` with no link and `off`, now refused) keep their
`kith_unlinked` row (`migrations/0019_kith_unlinked.sql`), which keeps Kith from
linking them again. A Game that ends drops its link.

2. **What it shows.** Linked, the Game's home (its Overview tab) opens with the kit's Kith section
(`<st-campaign-card variant="member">`, the same on every site): next session
and who is coming, the reader's answer, the Discord channel, what is coming up
and the last recap. A member with a seat at the Kith table answers from it
(`kith.answer`), which Kith keeps as their own answer. Every Game's home says
"Powered by kith.town", linked or not: the Kith section leads the home of every
campaign page in the Kith Framework family (Jrvs, Dec 17).

3. **The channel.** When the Mediator links a Kith table they run and Kith
names its Discord channel, that channel becomes the Game's, once
(`bindKithChannel`), the binding `/su bind` writes, so Play's rolls and the
Stop Sign post there with no second step. Only into a gap: never over a
channel the Game already has (one picked by hand stays), never taking one
(or its category) another Game or somebody's solo play holds, and only one the bot says the
Mediator can see (`bindablePlaces`, as the picker asks). Relinking or unlinking
leaves the channel as it is (as Duality Town's does): `/su unbind` or the
picker changes it, and the picker binds it when the bot was away as it was
linked. Unlinked Games and solo play bind by hand as before.

4. **The pilot.** A member with a player's seat at the Kith table gets their
pilot on it (Jrvs, for Duality: "name auto, sheet link if shared"): its
callsign or name, and its `/p/pilot/` address only while they share it. It is
written only when the seat Kith holds says otherwise, and a description
written there is kept.

5. **Kith is optional.** The crew, seats, Downtime, Stop Sign and play stay this site's; Kith never
writes a Game. Unbound (a Preview), unreachable or answering nothing, the
section says Kith can't be reached and the Game plays on.

6. **Made on Kith.** A Mediator who makes a table on Kith and picks Salvage
Union may have it made here too: Kith calls the `KithSite` entrypoint
(`apps/web/src/worker/kithSite.ts`) by a service binding, which only a Worker
on this Cloudflare account can make; its props name it `{ caller: "kith" }`.
It finds or makes their account by Discord id, makes a Game named for the Kith
table with them as its Mediator, links it, and answers the Game's
address, binding the table's channel as a link by hand does. The Game's id is
chosen once (`kith_provisions`), so asking again, or twice at once, answers the
same Game, as it stands (a later unlink holds). One they left is replaced by a
new one; the one they left stays linked for those still in it. What is "made"
and whose is read from the shared rows, so for the moment a Game takes to
publish its end it can still be answered, as the Games list shows it. A Game they linked to that table themselves, as its Mediator,
is answered as it is. A Mediator can still make a Game here alone.

7. **Brought onto Kith.** Kith keeps a table for every Game made here before it
(its back-port), in the Mediator's own circle, and links nothing until they
first sign in to Kith. Then it calls `KithSite.adopt` with the Game: if they
still run it (its Mediator), the Game is
linked to that table (the channel bound into a gap as above) and its address
answered; a Game already linked to another table keeps that link, and Kith is
told why. It is done once (`kith_adoptions`, one per Game and per table), so
an unlink since holds; a Game taken off Kith (`kith_unlinked`) is refused. Only its Mediator links it (a Game whose Organiser
stood in for a missing Mediator made them its Mediator when the role was
retired, ADR-030 §3).

8. **Seated from Kith.** A player who joins the Kith table (its invite link,
or the Mediator seating them there) is seated here too: Kith calls
`KithSite.seat`, which finds or makes their account and joins them through
the Game's own invite link, as `invites.redeem` does (minting it as its
Mediator would, if the Game has none yet). A member is left as they are;
nothing linked, or more than one Game linked to the table, is refused in
words. The Game's roster stays the one written here, and a removal made here
holds: a player the Mediator removed (`kith_seat_removals`) is refused until
the Game's own invite brings them back, and deleting their account here does
not clear it (the row is the Game's, dropped when the Game ends). Kith seats only into the Game whose
Mediator it checked runs the table (`gm`). `KithSite.seated` tells
Kith whether someone plays in the linked Game, and who mediates it, so Kith
checks this site's word before seating on Kith a player who joined here.
The other way round, a player who joins by the Game's own invite is seated at
the linked Kith table too (`seatOnKith`: `client.seat`, kept alive past the
answer by the request's `waitUntil`; best effort, only from the Game Kith
reads, never for an account with no Discord). A player Kith.town still hides
the table from (they joined before seats crossed over, or that seat missed) is
seated as they open the Game (`kith.table`), when Kith answered "no such
table" rather than not at all. Kith's answer to each seat is kept per Kith
table (`kith_seat_asks`), so opening the Game asks only where none is kept: a
player who left the table on Kith.town is never put back by a page view, and
one Kith refused is not asked on every view. A join here always asks, and
clears what was kept before. Rows from before `kith_seat_asks` existed are
none: a player seated at their join who left the Kith table before then is
seated once more the next time they open the Game.
