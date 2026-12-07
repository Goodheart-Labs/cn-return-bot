-- A miniature of production for migration 212: the columns of pipeline_runs
-- and everything_notewriters that it reads, the notewriter keys and the key
-- check of migration 184, and the roles of Supabase.
--
--   sudo docker run -d --rm --name cn-migration-test-212 -e POSTGRES_PASSWORD=test -p 55512:5432 postgres:17
--   export PGPASSWORD=test; PSQL="psql -h 127.0.0.1 -p 55512 -U postgres -v ON_ERROR_STOP=1 -q"
--   $PSQL -f migrations/212_x_tweet_api.fixture.sql
--   $PSQL --single-transaction -f migrations/212_x_tweet_api.sql
--   $PSQL -f migrations/212_x_tweet_api.verify.sql
--   sudo docker stop cn-migration-test-212

create role anon;
create role authenticated;
create role service_role;

create table pipeline_runs (
  id uuid primary key default gen_random_uuid(),
  tweet_id text not null,
  x_account text not null default 'stilt' check (x_account in ('stilt', 'wsdm')),
  bot_name text,
  outcome text not null,
  outcome_reason text,
  error_message text,
  final_stage text,
  note_text text,
  source_url text,
  note_status text,
  logs jsonb,
  created_at timestamptz not null default now()
);

create table everything_notewriters (
  id text primary key,
  name text not null,
  owner text not null,
  lease_minutes int not null default 120,
  last_seen_at timestamptz,
  outside boolean not null default false,
  notes_per_day int,
  max_open int,
  disabled_at timestamptz,
  disabled_reason text
);

create table everything_notewriter_keys (
  key_hash text primary key,
  notewriter_id text not null references everything_notewriters (id),
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  last_used_at timestamptz
);

-- As in migration 184.
create function everything_notewriter_from_key() returns everything_notewriters
language plpgsql set search_path = public as $$
declare
  v_key text := nullif(btrim(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-notewriter-key', '')), '');
  v_id text;
  w everything_notewriters;
begin
  if v_key is null then
    raise exception 'Send your notewriter key in the X-Notewriter-Key header' using errcode = 'PT401';
  end if;
  update everything_notewriter_keys set last_used_at = now()
   where key_hash = encode(sha256(convert_to(v_key, 'UTF8')), 'hex') and revoked_at is null
  returning notewriter_id into v_id;
  if not found then
    raise exception 'This notewriter key is not valid' using errcode = 'PT401';
  end if;
  update everything_notewriters set last_seen_at = now() where id = v_id returning * into w;
  if w.disabled_at is not null then
    raise exception 'The notewriter % is switched off: %', w.id, coalesce(w.disabled_reason, 'no reason given') using errcode = 'PT403';
  end if;
  return w;
end;
$$;

insert into everything_notewriters (id, name, owner) values
  ('claude-devbox', 'Claude on the devbox', 'Jim'),
  ('claude-hq-nathan', 'Claude on hq', 'Nathan');
insert into everything_notewriters (id, name, owner, outside, max_open) values
  ('jackson-hurley', 'Jackson''s notewriter', 'Jackson', true, 2);
insert into everything_notewriter_keys (key_hash, notewriter_id) values
  (encode(sha256(convert_to('cnw_hq', 'UTF8')), 'hex'), 'claude-hq-nathan'),
  (encode(sha256(convert_to('cnw_out', 'UTF8')), 'hex'), 'jackson-hurley');
