-- A miniature of production for migration 220: migration 214's fixture and
-- functions, plus the author column and two notes a person wrote.
--
--   sudo docker run -d --rm --name cn-migration-test -e POSTGRES_PASSWORD=test -p 55432:5432 postgres:17
--   PSQL="psql -h 127.0.0.1 -p 55432 -U postgres -v ON_ERROR_STOP=1 -q"   (with PGPASSWORD=test)
--   $PSQL -f migrations/220_tweet_notes_ai_only.fixture.sql
--   $PSQL --single-transaction -f migrations/220_tweet_notes_ai_only.sql
--   $PSQL -f migrations/220_tweet_notes_ai_only.verify.sql
\ir 214_tweet_notes.fixture.sql
\ir 214_tweet_notes.sql

alter table everything_notes add column author_id uuid;

-- A person's note next to an AI note on tweet 2001, and a tweet whose only
-- note a person wrote.
insert into everything_items (id, url, flagged_at) values
  ('00000000-0000-0000-0000-000000000007', 'https://x.com/someone/status/2007', null);
insert into everything_claims (id, item_id) values
  ('10000000-0000-0000-0000-000000000007', '00000000-0000-0000-0000-000000000007');
insert into everything_notes (id, claim_id, note, status, created_at, author_id) values
  ('20000000-0000-0000-0000-000000000021', '10000000-0000-0000-0000-000000000001', 'A person wrote this.', 'published', now(), gen_random_uuid()),
  ('20000000-0000-0000-0000-000000000007', '10000000-0000-0000-0000-000000000007', 'Only a person here.', 'published', now(), gen_random_uuid());
