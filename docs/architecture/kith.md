# Kith

ADR-070, decided 2026-12-15 by Jrvs (the Kith.town conversion plan: "sites keep their
own domain, look and play data; Kith runs the schedule, the roster and the
Discord side"), as Duality Town's ADR-006 did for its live tables. Kith
(kith.town) is the campaign hub every Kith.town game site shares.

1. **The link.** A Game names at most one Kith table, by its campaign id (`kith_links`,
`migrations/0013_kith_links.sql`). Its Mediator pastes the table's kith.town
address on the Game's page (`GameKith.tsx`, the `kith.link` call) and clears
it to unlink. The Worker asks Kith, through the `KITH` service binding
(`KithGateway`, as the Mediator's Discord id), that they run that table before
it keeps the link. A Game that ends drops its link.

2. **What it shows.** Every member sees Kith's section: the table's name linking to it on Kith, when
it next plays and how many said in, maybe and out, and the last few played
sessions with the recaps written on Kith. A member with a seat at the Kith
table answers that session from here (`kith.answer`), which Kith keeps as their
own answer. Every Game's page says "Powered by kith.town", linked or not.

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
