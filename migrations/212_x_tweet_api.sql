-- The X tweet API (GOO-922). A notewriter with its own key, such as Nathan's
-- Claude Code on hq, can now write notes for an X account over the same kind
-- of API as Common Notes' notewriter API v2 (migration 184): it lists the
-- account's tweets that wait for a note, reserves one, and answers with a
-- note or with no note. A note waits with the account's other notes, and the
-- feed watcher submits it like a note of the runner's own Claudes.
--
-- The code that uses these functions lives in Goodheart-Labs/wsdm-notewriter
-- (GOO-928): the runner's side in src/claude-notes/apiTweets.ts, the client in
-- src/x-tweet-api/, and the guide in docs/x-tweet-api.md. This repository
-- keeps only the schema.
--
-- How a tweet reaches the API. cn-x-watch hands a tweet over as a
-- pipeline_runs row of the bot claude-code, waiting at the final stage
-- claude_waiting. The runner that takes the account's tweets (the devbox's,
-- src/claude-notes/tweetRunner.ts in wsdm-notewriter) offers a share of them to the API: the
-- pipeline_state row `<account>:tweet_api_share`, a number from 0 to 1,
-- missing means 0. Before it offers a tweet, it screens the tweet's images
-- with Arachnid Shield, as it does before it starts a Claude, and moves the
-- row to api_waiting. So the API only ever lists tweets whose images were
-- screened. The stages, as in wsdm-notewriter's src/pipeline/orchestration/claudeTweets.ts:
--
--   claude_waiting   waits for the runner
--   api_waiting      screened and offered to the API
--   api_running      a notewriter reserved it
--
-- A notewriter sees an account's tweets only when its x_accounts names the
-- account. Nobody has one yet, and no account has a share yet, so nothing
-- changes until the team switches both on.
--
-- A tweet the API does not answer goes back to the runner, whose own Claude
-- then writes its note: when the reservation fails, when its deadline passes,
-- and when nobody reserved the tweet within 20 minutes of the offer. The
-- runner calls x_tweet_api_tidy on every round for the last two.
--
-- ORDER: apply before merging the PR of GOO-922. The runner calls
-- x_tweet_api_tidy from then on.
--
-- After applying: notify pgrst (at the end of this file) and run
-- `bun run gen-db-types`.

alter table everything_notewriters add column x_accounts text[] not null default '{}';
comment on column everything_notewriters.x_accounts is
  'The X accounts whose tweets the notewriter may take over the X tweet API (GOO-922), such as {wsdm}. Empty for none.';

create table x_tweet_reservations (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references pipeline_runs (id) on delete cascade,
  notewriter_id text not null references everything_notewriters (id),
  started_at timestamptz not null default now(),
  deadline timestamptz not null,
  ended_at timestamptz,
  outcome text check (outcome in ('note', 'no_note', 'failed', 'expired')),
  reason text check (length(reason) <= 2000),
  check ((ended_at is null) = (outcome is null))
);
comment on table x_tweet_reservations is
  'One notewriter''s turn on one X tweet over the X tweet API (GOO-922). run_id is the tweet''s pipeline_runs row. A tweet has at most one open reservation.';
create unique index x_tweet_reservations_one_open on x_tweet_reservations (run_id) where ended_at is null;
create index x_tweet_reservations_by_notewriter on x_tweet_reservations (notewriter_id, started_at desc);
create index x_tweet_reservations_open_by_deadline on x_tweet_reservations (deadline) where ended_at is null;

alter table x_tweet_reservations enable row level security;
revoke all on x_tweet_reservations from anon, authenticated;
grant select on x_tweet_reservations to service_role;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

-- Everything that is wrong with an X note, in the words of xNoteProblems and
-- sourceProblems in wsdm-notewriter's src/claude-notes/xTweets.ts, which the runner's Claudes
-- go through. The two must agree: xNoteRules.sql.test.ts checks the cases of
-- this migration's verify file against the TypeScript. A note has at most
-- 280 characters, where each link counts as one, and at least one link. A
-- note for the WSDM Cup account (ACCOUNTS_WITH_SOURCE_DETAILS) also needs a
-- url, a quote and an explanation for each source, and each of its links
-- among the sources.
create function x_note_problems(p_account text, p_note text, p_sources jsonb) returns text[]
language plpgsql immutable set search_path = public as $$
declare
  max_chars constant int := 280;
  v_problems text[] := '{}';
  v_length int := length(regexp_replace(p_note, 'https?://\S+', 'X', 'g'));
  v_links text[] := array(select m[1] from regexp_matches(p_note, '(https?://\S+)', 'g') m);
  v_urls text[];
  s jsonb;
  v_link text;
begin
  if v_length > max_chars then
    v_problems := v_problems || format('The note has %s characters, counting each link as one. X allows %s.', v_length, max_chars);
  end if;
  if cardinality(v_links) = 0 then
    v_problems := v_problems || 'The note has no link. X requires at least one source link.'::text;
  end if;
  if p_account <> 'wsdm' then return v_problems; end if;
  if jsonb_typeof(p_sources) is distinct from 'array' or jsonb_array_length(p_sources) = 0 then
    return v_problems || 'The note has no sources. Give each of its links in "sources" with a quote and what it supports.'::text;
  end if;
  for s in select * from jsonb_array_elements(p_sources) loop
    if coalesce(s ->> 'url', '') = '' or btrim(coalesce(s ->> 'quote', '')) = '' or btrim(coalesce(s ->> 'explanation', '')) = '' then
      v_problems := v_problems || format('The source %s needs a url, a quote and an explanation.', coalesce(nullif(s ->> 'url', ''), 'without a url'));
    end if;
  end loop;
  v_urls := array(select x ->> 'url' from jsonb_array_elements(p_sources) x);
  foreach v_link in array v_links loop
    if not v_link = any(v_urls) then
      v_problems := v_problems || format('The link %s is in the note but not in "sources".', v_link);
    end if;
  end loop;
  return v_problems;
end;
$$;

-- Puts an offered or reserved tweet back for the runner, whose own Claude
-- then answers it. The runner knows such a tweet by logs.claude.api.returnedAt
-- and never offers it again. A row that is no longer open stays as it is.
create function x_tweet_return_to_runner(p_run uuid, p_reason text) returns void
language sql set search_path = public as $$
  update pipeline_runs
     set final_stage = 'claude_waiting',
         logs = jsonb_set(logs, '{claude,api}',
                          coalesce(logs #> '{claude,api}', '{}') || jsonb_build_object('returnedAt', now(), 'returnReason', p_reason))
   where id = p_run and outcome = 'in_progress' and final_stage in ('api_waiting', 'api_running');
$$;

-- Ends a reservation. A failed or expired one gives its tweet back to the runner.
create function x_tweet_end_reservation(r x_tweet_reservations, p_outcome text, p_reason text) returns void
language plpgsql set search_path = public as $$
begin
  update x_tweet_reservations set ended_at = now(), outcome = p_outcome, reason = left(p_reason, 2000) where id = r.id;
  if p_outcome in ('failed', 'expired') then
    perform x_tweet_return_to_runner(r.run_id, format('The reservation of %s %s: %s', r.notewriter_id, p_outcome, p_reason));
  end if;
end;
$$;

-- The notewriter's open reservation, locked, and its tweet's row, locked,
-- when the reservation's deadline has not passed and the tweet still waits
-- for this answer.
create function x_tweet_open_reservation(p_reservation uuid, p_notewriter text, out r x_tweet_reservations, out t pipeline_runs)
language plpgsql set search_path = public as $$
begin
  select * into r from x_tweet_reservations where id = p_reservation for update;
  if not found then raise exception 'There is no X tweet reservation %', p_reservation using errcode = 'PT404'; end if;
  if r.notewriter_id <> p_notewriter then
    raise exception 'Reservation % is not yours', p_reservation using errcode = 'PT403';
  end if;
  if r.ended_at is not null then
    raise exception 'Reservation % already ended as %', p_reservation, r.outcome using errcode = 'PT409';
  end if;
  if r.deadline <= now() then
    raise exception 'The deadline of reservation % passed at %. The tweet goes back to our own note writer.', p_reservation, r.deadline using errcode = 'PT409';
  end if;
  select * into t from pipeline_runs where id = r.run_id for update;
  if t.outcome <> 'in_progress' or t.final_stage <> 'api_running' then
    raise exception 'The tweet of reservation % is closed: %', p_reservation, coalesce(t.error_message, t.outcome) using errcode = 'PT409';
  end if;
end;
$$;

-- Adds the answer to logs.claude of the tweet's row.
create function x_tweet_claude_log(t pipeline_runs, p_add jsonb) returns jsonb
language sql immutable set search_path = public as $$
  select jsonb_set(t.logs, '{claude}', coalesce(t.logs -> 'claude', '{}') || jsonb_strip_nulls(p_add))
$$;

-- ---------------------------------------------------------------------------
-- The API: the website's public key or our secret key, plus a notewriter key
-- ---------------------------------------------------------------------------

-- The tweets offered to the API of the accounts the notewriter may take,
-- the longest waiting first.
create function notewriter_api_x_tweets(p_limit int default 10) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  max_limit constant int := 50;
  w everything_notewriters := everything_notewriter_from_key();
begin
  if cardinality(w.x_accounts) = 0 then
    raise exception 'The notewriter % may take no X account''s tweets. Ask the team.', w.id using errcode = 'PT403';
  end if;
  if p_limit is null or p_limit not between 1 and max_limit then
    raise exception 'limit is 1 to %', max_limit using errcode = 'PT400';
  end if;
  return jsonb_build_object('tweets', coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', t.id, 'tweet_id', t.tweet_id, 'url', 'https://x.com/i/status/' || t.tweet_id,
             'x_account', t.x_account, 'handed_over_at', t.created_at) order by t.created_at)
      from (select * from pipeline_runs
             where final_stage = 'api_waiting' and outcome = 'in_progress' and bot_name = 'claude-code'
               and x_account = any(w.x_accounts)
             order by created_at limit p_limit) t), '[]'));
end;
$$;

-- Reserves a tweet the API offers. The answer carries the tweet as our own
-- Claudes read it and the rules its note must keep. "taken" means another
-- notewriter reserved it first, or it went back to our own note writer.
create function notewriter_api_x_reserve(p_tweet uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  -- Our own Claudes answer a tweet in a few minutes.
  lease constant interval := interval '60 minutes';
  -- The X run and cn-x-watch fail a tweet still open this long after it was
  -- handed over (CLAUDE_TWEET_MAX_WAIT_MINUTES in claudeTweets.ts).
  sweep constant interval := interval '180 minutes';
  w everything_notewriters := everything_notewriter_from_key();
  t pipeline_runs;
  r x_tweet_reservations;
begin
  select * into t from pipeline_runs where id = p_tweet and bot_name = 'claude-code' for update;
  if not found then raise exception 'There is no X tweet %', p_tweet using errcode = 'PT404'; end if;
  if not t.x_account = any(w.x_accounts) then
    raise exception 'The notewriter % may not take the tweets of the X account %', w.id, t.x_account using errcode = 'PT403';
  end if;
  if t.outcome <> 'in_progress' or t.final_stage <> 'api_waiting' then
    return jsonb_build_object('kind', 'taken');
  end if;
  if w.max_open is not null and (select count(*) from x_tweet_reservations
                                   where notewriter_id = w.id and ended_at is null and deadline > now()) >= w.max_open then
    raise exception 'The notewriter % may hold % tweets at once and holds them. Answer or fail one first.', w.id, w.max_open using errcode = 'PT429';
  end if;
  insert into x_tweet_reservations (run_id, notewriter_id, deadline)
  values (t.id, w.id, least(now() + lease, t.created_at + sweep))
  returning * into r;
  update pipeline_runs
     set final_stage = 'api_running',
         logs = x_tweet_claude_log(t, jsonb_build_object('notewriter', w.id, 'startedAt', now(), 'reservation', r.id))
   where id = t.id;
  return jsonb_build_object(
    'kind', 'reserved', 'reservation', r.id, 'deadline', r.deadline,
    'tweet', jsonb_build_object('id', t.id, 'tweet_id', t.tweet_id, 'url', 'https://x.com/i/status/' || t.tweet_id,
                                'x_account', t.x_account, 'input', t.logs #>> '{claude,input}'),
    'rules', jsonb_build_object('max_chars', 280, 'sources_required', t.x_account = 'wsdm'));
end;
$$;

-- Answers a reserved tweet with a note, which waits to be submitted as a
-- runner's Claude's note does (saveXNote in wsdm-notewriter's xTweets.ts).
-- p_note: note (with its links), reasoning, sources [{url, quote, explanation}].
create function notewriter_api_x_note(p_reservation uuid, p_note jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  max_note constant int := 2000;
  max_sources constant int := 8;
  max_field constant int := 2000;
  w everything_notewriters := everything_notewriter_from_key();
  o record;
  v_note text;
  v_sources jsonb;
  v_problems text[];
begin
  if jsonb_typeof(p_note) is distinct from 'object' or jsonb_typeof(p_note -> 'note') is distinct from 'string' then
    raise exception 'note is an object: note, reasoning, and sources [{url, quote, explanation}]' using errcode = 'PT400';
  end if;
  v_note := btrim(p_note ->> 'note', E' \t\r\n');
  v_sources := coalesce(p_note -> 'sources', '[]');
  if length(v_note) > max_note or length(p_note ->> 'reasoning') > max_field then
    raise exception 'A note or its reasoning has at most % characters', max_note using errcode = 'PT400';
  end if;
  if jsonb_typeof(v_sources) <> 'array' or jsonb_array_length(v_sources) > max_sources
     or exists (select 1 from jsonb_array_elements(v_sources) x
                 where jsonb_typeof(x) <> 'object' or length(x ->> 'url') > max_field
                    or length(x ->> 'quote') > max_field or length(x ->> 'explanation') > max_field) then
    raise exception 'sources is a list of at most % objects {url, quote, explanation}, each field at most % characters', max_sources, max_field using errcode = 'PT400';
  end if;
  o := x_tweet_open_reservation(p_reservation, w.id);
  v_problems := x_note_problems((o.t).x_account, v_note, v_sources);
  if cardinality(v_problems) > 0 then
    raise exception 'The note was not saved. %', array_to_string(v_problems, ' ') using errcode = 'PT400';
  end if;
  update pipeline_runs
     set outcome = 'candidate', outcome_reason = 'queued', final_stage = 'candidate',
         note_text = v_note,
         source_url = array_to_string(array(select m[1] from regexp_matches(v_note, '(https?://\S+)', 'g') m), ' '),
         note_status = 'CORRECTION WITH TRUSTWORTHY CITATION',
         logs = x_tweet_claude_log(o.t, jsonb_build_object(
           'note', v_note, 'reasoning', p_note ->> 'reasoning', 'answeredAt', now(),
           'sources', (select jsonb_agg(jsonb_build_object('url', x -> 'url', 'quote', x -> 'quote', 'explanation', x -> 'explanation'))
                         from jsonb_array_elements(v_sources) x)))
   where id = (o.t).id;
  perform x_tweet_end_reservation(o.r, 'note', null);
  return jsonb_build_object('kind', 'queued');
end;
$$;

-- Answers a reserved tweet with no note, as declineXTweet in xTweets.ts does.
create function notewriter_api_x_no_note(p_reservation uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  w everything_notewriters := everything_notewriter_from_key();
  o record;
begin
  if btrim(coalesce(p_reason, '')) = '' or length(p_reason) > 2000 then
    raise exception 'No note needs its reason, at most 2,000 characters' using errcode = 'PT400';
  end if;
  o := x_tweet_open_reservation(p_reservation, w.id);
  update pipeline_runs
     set outcome = 'rejected', outcome_reason = 'no_correction_needed', final_stage = 'note_writing',
         logs = x_tweet_claude_log(o.t, jsonb_build_object('reason', p_reason, 'answeredAt', now()))
   where id = (o.t).id;
  perform x_tweet_end_reservation(o.r, 'no_note', p_reason);
  return '{}'::jsonb;
end;
$$;

-- Gives a reserved tweet up. It goes back to our own note writer.
create function notewriter_api_x_fail(p_reservation uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  w everything_notewriters := everything_notewriter_from_key();
  o record;
begin
  if btrim(coalesce(p_reason, '')) = '' or length(p_reason) > 500 then
    raise exception 'A failure needs its reason, at most 500 characters' using errcode = 'PT400';
  end if;
  o := x_tweet_open_reservation(p_reservation, w.id);
  perform x_tweet_end_reservation(o.r, 'failed', p_reason);
  return '{}'::jsonb;
end;
$$;

-- ---------------------------------------------------------------------------
-- For the runner, with the secret key
-- ---------------------------------------------------------------------------

-- What changes with the clock alone. Reservations whose deadline passed end
-- as expired, and offered tweets nobody reserved within 20 minutes go back to
-- the runner. The runner calls it on every round.
create function x_tweet_api_tidy(out expired int, out returned int)
language plpgsql set search_path = public as $$
declare
  unreserved_for constant interval := interval '20 minutes';
  r x_tweet_reservations;
  v_run uuid;
begin
  expired := 0;
  for r in select * from x_tweet_reservations where ended_at is null and deadline <= now() for update skip locked loop
    perform x_tweet_end_reservation(r, 'expired', 'The deadline passed without an answer');
    expired := expired + 1;
  end loop;
  returned := 0;
  for v_run in select id from pipeline_runs
                where final_stage = 'api_waiting' and outcome = 'in_progress'
                  and (logs #>> '{claude,api,offeredAt}')::timestamptz <= now() - unreserved_for
                  for update skip locked loop
    perform x_tweet_return_to_runner(v_run, 'No notewriter reserved it within 20 minutes');
    returned := returned + 1;
  end loop;
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'x_note_problems(text, text, jsonb)',
    'x_tweet_return_to_runner(uuid, text)',
    'x_tweet_end_reservation(x_tweet_reservations, text, text)',
    'x_tweet_open_reservation(uuid, text)',
    'x_tweet_claude_log(pipeline_runs, jsonb)',
    'x_tweet_api_tidy()'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
  foreach f in array array[
    'notewriter_api_x_tweets(int)',
    'notewriter_api_x_reserve(uuid)',
    'notewriter_api_x_note(uuid, jsonb)',
    'notewriter_api_x_no_note(uuid, text)',
    'notewriter_api_x_fail(uuid, text)'
  ] loop
    execute format('revoke all on function %s from public', f);
    execute format('grant execute on function %s to anon, authenticated, service_role', f);
  end loop;
end;
$$;

notify pgrst, 'reload schema';
