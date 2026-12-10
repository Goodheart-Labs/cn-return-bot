-- A miniature of production for migration 214: the roles, Supabase's default
-- grants, and the few columns of the five tables the two functions read.
--
--   sudo docker run -d --rm --name cn-migration-test -e POSTGRES_PASSWORD=test -p 55432:5432 postgres:17
--   PSQL="psql -h 127.0.0.1 -p 55432 -U postgres -v ON_ERROR_STOP=1 -q"   (with PGPASSWORD=test)
--   $PSQL -f migrations/214_tweet_notes.fixture.sql
--   $PSQL --single-transaction -f migrations/214_tweet_notes.sql
--   $PSQL -f migrations/214_tweet_notes.verify.sql
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
grant usage on schema public to anon, authenticated, service_role;
-- Supabase grants every new function to all three roles.
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;

create table notes (note_id text primary key, tweet_id text, note_text text, cn_status text, submitted_at timestamptz);
create table everything_items (id uuid primary key default gen_random_uuid(), url text not null, flagged_at timestamptz);
create table everything_claims (id uuid primary key default gen_random_uuid(), item_id uuid not null references everything_items (id));
create table everything_notes (
  id uuid primary key default gen_random_uuid(),
  claim_id uuid references everything_claims (id),
  x_note_id text unique references notes (note_id),
  note text not null,
  status text not null default 'published',
  created_at timestamptz not null default now()
);
create table everything_note_sources (
  id uuid primary key default gen_random_uuid(),
  note_id uuid not null references everything_notes (id),
  url text not null,
  sort_order int not null default 0
);
-- The tables are closed to the public key, as in production, so the functions
-- are the only way in.
alter table notes enable row level security;
alter table everything_items enable row level security;

-- Three X notes: an old one, a new one, and one that was never submitted and
-- so has no twin.
insert into notes values
  ('9001', '1001', 'Old note. https://example.org/a', 'CURRENTLY_RATED_HELPFUL', now() - interval '40 days'),
  ('9002', '1002', 'New note. https://example.org/b', 'NEEDS_MORE_RATINGS', now() - interval '1 hour'),
  ('9003', '1003', 'Never submitted.', null, null);
insert into everything_notes (x_note_id, note, created_at)
select note_id, note_text, submitted_at from notes where submitted_at is not null;

-- Posts: a tweet with two Common Notes notes (one of them a draft), a tweet
-- on twitter.com that also has an X note, a flagged tweet, a tweet without a
-- note, and two pages that are no tweet.
insert into everything_items (id, url, flagged_at) values
  ('00000000-0000-0000-0000-000000000001', 'https://x.com/someone/status/2001', null),
  ('00000000-0000-0000-0000-000000000002', 'https://twitter.com/someone/status/1002?s=20', null),
  ('00000000-0000-0000-0000-000000000003', 'https://x.com/someone/status/2003', now()),
  ('00000000-0000-0000-0000-000000000004', 'https://x.com/someone/status/2004', null),
  ('00000000-0000-0000-0000-000000000005', 'https://x.com/i/history', null),
  ('00000000-0000-0000-0000-000000000006', 'https://example.org/x.com/someone/status/2006', null);
insert into everything_claims (id, item_id)
select ('10000000-0000-0000-0000-00000000000' || n)::uuid, ('00000000-0000-0000-0000-00000000000' || n)::uuid from generate_series(1, 6) n;
insert into everything_notes (id, claim_id, note, status, created_at) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'A note on the tweet.', 'published', now() - interval '2 hours'),
  ('20000000-0000-0000-0000-000000000011', '10000000-0000-0000-0000-000000000001', 'A draft.', 'draft', now()),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000002', 'A second voice.', 'published', now() - interval '50 days'),
  ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003', 'On a flagged post.', 'published', now()),
  ('20000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000005', 'Not a tweet.', 'published', now()),
  ('20000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006', 'Not a tweet either.', 'published', now());
-- Two quotes from one source and one from another: each address shows once.
insert into everything_note_sources (note_id, url, sort_order) values
  ('20000000-0000-0000-0000-000000000001', 'https://example.org/one', 0),
  ('20000000-0000-0000-0000-000000000001', 'https://example.org/two', 1),
  ('20000000-0000-0000-0000-000000000001', 'https://example.org/one', 2);
