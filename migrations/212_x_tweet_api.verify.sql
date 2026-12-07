-- Checks for migration 212, run after it against its fixture (the commands
-- are at the top of 212_x_tweet_api.fixture.sql). The block ends by raising
-- an error that carries every result, so nothing it wrote stays. Each result
-- should be true, and a null counts as a failure.
--
-- Inside one transaction now() never moves, so the checks move timestamps
-- back by hand where time would have passed.

-- The SQLSTATE a statement raises, or null when it succeeds. Each call is a
-- savepoint, so a refused call leaves nothing behind.
create or replace function pg_temp.sqlstate_of(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return null;
exception when others then
  return sqlstate;
end;
$$;

-- Calls the API as the notewriter with this key, as PostgREST passes the header.
create or replace function pg_temp.as_key(p_key text) returns void language sql as $$
  select set_config('request.headers', json_build_object('x-notewriter-key', p_key)::text, true)
$$;

-- A tweet cn-x-watch handed over, and listed on the API when p_listed.
create or replace function pg_temp.tweet(p_account text, p_listed boolean, p_age interval default '0') returns uuid language sql as $$
  insert into pipeline_runs (tweet_id, x_account, bot_name, outcome, final_stage, logs, created_at)
  values ((random() * 1e15)::bigint::text, p_account, 'claude-code', 'in_progress',
          case when p_listed then 'api_waiting' else 'claude_waiting' end,
          jsonb_build_object('claude', jsonb_build_object('input', 'The post says the study had 4,000 participants.')
                                       || case when p_listed then jsonb_build_object('api', jsonb_build_object('listedAt', now())) else '{}' end),
          now() - p_age)
  returning id
$$;

do $$
declare
  r jsonb := '{}';
  x jsonb;
  a uuid := pg_temp.tweet('wsdm', true);
  b uuid := pg_temp.tweet('stilt', true);
  c uuid := pg_temp.tweet('wsdm', false);
  d uuid;
  e uuid;
  g uuid;
  h uuid;
  late uuid;
  res_a uuid;
  res uuid;
  good_note jsonb := '{"note": "The study had 40 participants, not 4,000. https://a.example/study", "reasoning": "The paper says so.",
                       "sources": [{"url": "https://a.example/study", "quote": "Forty participants were enrolled", "explanation": "The number enrolled.", "extra": "dropped"}]}';
begin
  -- The rules of a note. Each case: the account, the note, its sources, and
  -- the problems joined by " | ".
  r := r || jsonb_build_object('x_note_cases', (select bool_and(array_to_string(x_note_problems(acc, note, src::jsonb), ' | ') = expected) from (values
    ('stilt', 'The study had 40 participants. https://a.example/study', '[]', ''),
    ('stilt', 'The study had 40 participants.', '[]', 'The note has no link. X requires at least one source link.'),
    ('stilt', 'The study enrolled forty people and not four thousand as the post claims, and the four thousand figure counts the people who were screened before the trial began. The study enrolled forty people and not four thousand as the post claims, and the four thousand figure counts the p https://a.example/long', '[]', ''),
    ('stilt', 'The study enrolled forty people and not four thousand as the post claims, and the four thousand figure counts the people who were screened before the trial began. The study enrolled forty people and not four thousand as the post claims, and the four thousand figure counts the pe https://a.example/long', '[]', 'The note has 281 characters, counting each link as one. X allows 280.'),
    ('wsdm', 'The study had 40 participants. https://a.example/study', '[{"url": "https://a.example/study", "quote": "Forty were enrolled", "explanation": "The count."}]', ''),
    ('wsdm', 'The study had 40 participants. https://a.example/study', '[]', 'The note has no sources. Give each of its links in "sources" with a quote and what it supports.'),
    ('wsdm', 'The study had 40 participants.', '[]', 'The note has no link. X requires at least one source link. | The note has no sources. Give each of its links in "sources" with a quote and what it supports.'),
    ('wsdm', 'The study had 40 participants. https://a.example/study', '[{"url": "https://a.example/study", "quote": " ", "explanation": "The count."}]', 'The source https://a.example/study needs a url, a quote and an explanation.'),
    ('wsdm', 'The study had 40 participants. https://a.example/study', '[{"url": "", "quote": "Forty", "explanation": "The count."}]', 'The source without a url needs a url, a quote and an explanation. | The link https://a.example/study is in the note but not in "sources".'),
    ('wsdm', 'Two links. https://a.example/study https://b.example/other', '[{"url": "https://a.example/study", "quote": "Forty", "explanation": "The count."}]', 'The link https://b.example/other is in the note but not in "sources".')
  ) as cases(acc, note, src, expected)));

  -- Without a key, and without an account to take.
  perform set_config('request.headers', '{}', true);
  r := r || jsonb_build_object('no_key_401', pg_temp.sqlstate_of('select notewriter_api_x_tweets()') = 'PT401');
  perform pg_temp.as_key('cnw_hq');
  r := r || jsonb_build_object('no_account_403', pg_temp.sqlstate_of('select notewriter_api_x_tweets()') = 'PT403');

  -- Listing shows only listed tweets of the notewriter's accounts.
  update everything_notewriters set x_accounts = '{wsdm}' where id = 'claude-hq-nathan';
  x := notewriter_api_x_tweets();
  r := r || jsonb_build_object(
    'lists_only_listed_tweets_of_its_accounts', (select array_agg((t ->> 'id')::uuid) = array[a] from jsonb_array_elements(x -> 'tweets') t),
    'listed_tweet_has_its_address', x #>> '{tweets,0,url}' like 'https://x.com/i/status/%',
    'limit_checked', pg_temp.sqlstate_of('select notewriter_api_x_tweets(0)') = 'PT400');

  -- An outside notewriter without the account may not reserve.
  perform pg_temp.as_key('cnw_out');
  r := r || jsonb_build_object('other_account_403', pg_temp.sqlstate_of(format('select notewriter_api_x_reserve(%L)', a)) = 'PT403');

  -- Reserving moves the row to api_running and hands out the input.
  perform pg_temp.as_key('cnw_hq');
  x := notewriter_api_x_reserve(a);
  res_a := (x ->> 'reservation')::uuid;
  r := r || jsonb_build_object(
    'reserved', x ->> 'kind' = 'reserved',
    'reserve_gives_the_input', x #>> '{tweet,input}' = 'The post says the study had 4,000 participants.',
    'reserve_gives_the_rules', x -> 'rules' = '{"max_chars": 280, "sources_required": true}',
    'reserved_row_runs', (select final_stage = 'api_running' and logs #>> '{claude,notewriter}' = 'claude-hq-nathan' from pipeline_runs where id = a),
    'deadline_in_an_hour', (select deadline = now() + interval '60 minutes' from x_tweet_reservations where id = res_a),
    'unlisted_once_reserved', jsonb_array_length(notewriter_api_x_tweets() -> 'tweets') = 0,
    'unlisted_tweet_taken', notewriter_api_x_reserve(c) ->> 'kind' = 'taken',
    'other_account_tweet_403', pg_temp.sqlstate_of(format('select notewriter_api_x_reserve(%L)', b)) = 'PT403');

  -- A second notewriter finds it taken, and cannot answer for the first.
  update everything_notewriters set x_accounts = '{wsdm}' where id = 'jackson-hurley';
  perform pg_temp.as_key('cnw_out');
  r := r || jsonb_build_object(
    'second_reserve_taken', notewriter_api_x_reserve(a) ->> 'kind' = 'taken',
    'answer_for_other_403', pg_temp.sqlstate_of(format('select notewriter_api_x_no_note(%L, ''no'')', res_a)) = 'PT403',
    'one_open_reservation_per_tweet', pg_temp.sqlstate_of(format('insert into x_tweet_reservations (run_id, notewriter_id, deadline) values (%L, ''jackson-hurley'', now())', a)) = '23505');

  -- A note that breaks a rule is refused and changes nothing.
  perform pg_temp.as_key('cnw_hq');
  r := r || jsonb_build_object(
    'note_without_link_400', pg_temp.sqlstate_of(format('select notewriter_api_x_note(%L, %L)', res_a, '{"note": "No link here.", "sources": []}')) = 'PT400',
    'note_without_sources_400', pg_temp.sqlstate_of(format('select notewriter_api_x_note(%L, %L)', res_a, '{"note": "A link https://a.example/study"}')) = 'PT400',
    'note_not_object_400', pg_temp.sqlstate_of(format('select notewriter_api_x_note(%L, %L)', res_a, '"text"')) = 'PT400',
    'refused_note_changes_nothing', (select outcome = 'in_progress' and final_stage = 'api_running' from pipeline_runs where id = a));

  -- A good note goes into the queue as the runner's notes do.
  x := notewriter_api_x_note(res_a, good_note);
  r := r || jsonb_build_object(
    'note_queued', x ->> 'kind' = 'queued',
    'row_is_queued_candidate', (select outcome = 'candidate' and outcome_reason = 'queued' and final_stage = 'candidate'
                                       and note_text = 'The study had 40 participants, not 4,000. https://a.example/study'
                                       and source_url = 'https://a.example/study'
                                       and note_status = 'CORRECTION WITH TRUSTWORTHY CITATION'
                                  from pipeline_runs where id = a),
    'sources_kept_without_extra_fields', (select logs #> '{claude,sources}' = '[{"url": "https://a.example/study", "quote": "Forty participants were enrolled", "explanation": "The number enrolled."}]'
                                          and logs #>> '{claude,reasoning}' = 'The paper says so.' and logs #>> '{claude,input}' is not null from pipeline_runs where id = a),
    'reservation_ended_as_note', (select outcome = 'note' from x_tweet_reservations where id = res_a),
    'second_note_409', pg_temp.sqlstate_of(format('select notewriter_api_x_note(%L, %L)', res_a, good_note)) = 'PT409');

  -- No note.
  h := pg_temp.tweet('wsdm', true);
  res := (notewriter_api_x_reserve(h) ->> 'reservation')::uuid;
  r := r || jsonb_build_object(
    'no_note_needs_reason', pg_temp.sqlstate_of(format('select notewriter_api_x_no_note(%L, '' '')', res)) = 'PT400');
  perform notewriter_api_x_no_note(res, 'The post is right.');
  r := r || jsonb_build_object(
    'no_note_rejects_row', (select outcome = 'rejected' and outcome_reason = 'no_correction_needed' and logs #>> '{claude,reason}' = 'The post is right.' from pipeline_runs where id = h),
    'reservation_ended_as_no_note', (select outcome = 'no_note' from x_tweet_reservations where id = res));

  -- A failure puts the tweet back on the list for the other notewriters.
  d := pg_temp.tweet('wsdm', true);
  res := (notewriter_api_x_reserve(d) ->> 'reservation')::uuid;
  perform notewriter_api_x_fail(res, 'Could not open the sources');
  r := r || jsonb_build_object(
    'failed_tweet_listed_again', (select outcome = 'in_progress' and final_stage = 'api_waiting' and logs #>> '{claude,api,returnedAt}' is not null
                                    from pipeline_runs where id = d),
    'reservation_ended_as_failed', (select outcome = 'failed' from x_tweet_reservations where id = res),
    'failed_tweet_not_listed_for_it', not exists (select 1 from jsonb_array_elements(notewriter_api_x_tweets() -> 'tweets') t where (t ->> 'id')::uuid = d),
    'failed_tweet_not_reserved_again_409', pg_temp.sqlstate_of(format('select notewriter_api_x_reserve(%L)', d)) = 'PT409');
  perform pg_temp.as_key('cnw_out');
  r := r || jsonb_build_object(
    'failed_tweet_listed_for_others', exists (select 1 from jsonb_array_elements(notewriter_api_x_tweets() -> 'tweets') t where (t ->> 'id')::uuid = d));
  perform pg_temp.as_key('cnw_hq');

  -- A reservation past its deadline refuses the answer, and the next listing
  -- ends it and lists its tweet again.
  e := pg_temp.tweet('wsdm', true);
  res := (notewriter_api_x_reserve(e) ->> 'reservation')::uuid;
  update x_tweet_reservations set deadline = now() - interval '1 second' where id = res;
  r := r || jsonb_build_object('answer_after_deadline_409', pg_temp.sqlstate_of(format('select notewriter_api_x_no_note(%L, ''late'')', res)) = 'PT409');
  perform pg_temp.as_key('cnw_out');
  x := notewriter_api_x_tweets();
  r := r || jsonb_build_object(
    'reservation_expired', (select outcome = 'expired' from x_tweet_reservations where id = res),
    'expired_tweet_listed_again', (select final_stage = 'api_waiting' from pipeline_runs where id = e),
    'expired_tweet_listed_for_others', exists (select 1 from jsonb_array_elements(x -> 'tweets') t where (t ->> 'id')::uuid = e));
  perform pg_temp.as_key('cnw_hq');

  -- A tweet the sweep closed while reserved refuses the answer, and its
  -- expiry later leaves the closed row alone.
  g := pg_temp.tweet('wsdm', true);
  res := (notewriter_api_x_reserve(g) ->> 'reservation')::uuid;
  update pipeline_runs set outcome = 'failed', final_stage = 'error', error_message = 'swept' where id = g;
  r := r || jsonb_build_object('answer_on_swept_tweet_409', pg_temp.sqlstate_of(format('select notewriter_api_x_no_note(%L, ''late'')', res)) = 'PT409');
  update x_tweet_reservations set deadline = now() - interval '1 second' where id = res;
  perform notewriter_api_x_tweets();
  r := r || jsonb_build_object('swept_tweet_stays_closed', (select outcome = 'failed' and final_stage = 'error' from pipeline_runs where id = g));

  -- A tweet close to its sweep gets a deadline at the sweep.
  late := pg_temp.tweet('wsdm', true, interval '170 minutes');
  x := notewriter_api_x_reserve(late);
  r := r || jsonb_build_object('deadline_capped_at_sweep', (select deadline = created_at + interval '180 minutes' from x_tweet_reservations res join pipeline_runs p on p.id = res.run_id where res.id = (x ->> 'reservation')::uuid));

  -- An outside notewriter's limit on open reservations.
  perform pg_temp.as_key('cnw_out');
  perform notewriter_api_x_reserve(pg_temp.tweet('wsdm', true));
  perform notewriter_api_x_reserve(pg_temp.tweet('wsdm', true));
  r := r || jsonb_build_object('max_open_429', pg_temp.sqlstate_of(format('select notewriter_api_x_reserve(%L)', pg_temp.tweet('wsdm', true))) = 'PT429');

  -- Who may call what.
  r := r || jsonb_build_object(
    'anon_may_call_api', has_function_privilege('anon', 'notewriter_api_x_reserve(uuid)', 'execute'),
    'anon_may_not_expire', not has_function_privilege('anon', 'x_tweet_expire_reservations()', 'execute'),
    'anon_may_not_return', not has_function_privilege('anon', 'x_tweet_return_to_list(uuid, text)', 'execute'),
    'anon_cannot_read_reservations', not has_table_privilege('anon', 'x_tweet_reservations', 'select'));

  raise exception 'RESULTS %', r;
end;
$$;
