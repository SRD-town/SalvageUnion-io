-- Sign in with Kith (kithtown/worker/auth `handOff`, `HAND_OFF_TIE_SQL`):
-- each account tied to the Kith account it signs in through, as
-- `kith:<Kith's account id>`. Null until its first Sign in with Kith, which
-- ties the account this Discord id already signs in to, or makes one.
alter table accounts add column central_id text;
create unique index if not exists accounts_by_central_id on accounts(central_id);
