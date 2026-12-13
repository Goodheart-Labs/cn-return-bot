-- Checks for migration 214. Run it after the migration on the fixture
-- (214_tweet_notes.fixture.sql). It changes nothing. Every value should be
-- true.
select
  everything_tweet_id('https://x.com/a/status/123') = '123'
    and everything_tweet_id('https://twitter.com/a/status/123?s=20') = '123'
    and everything_tweet_id('https://mobile.twitter.com/a/status/123/photo/1') = '123'
    and everything_tweet_id('https://x.com/i/history') is null
    and everything_tweet_id('https://x.com/a/status/12x') is null
    and everything_tweet_id('https://example.org/x.com/a/status/123') is null as tweet_id_of_an_address,
  (select array_agg(id order by id) from unnest(x_tweet_note_ids()) id) = '{1001,1002,2001}' as every_noted_tweet_once,
  (select array_agg(id order by id) from unnest(x_tweet_note_ids(now() - interval '1 day')) id) = '{1002,2001}' as only_the_new_ones_since,
  x_tweet_note_ids(now() + interval '1 day') = '{}' as none_is_an_empty_list,
  (select array_agg(origin || ':' || note order by written) from x_tweet_notes('{1002}'))
    = '{"commonnotes:A second voice.","x:New note. https://example.org/b"}' as both_kinds_on_one_tweet,
  (select count(*) = 1 and bool_and(x_status = 'CURRENTLY_RATED_HELPFUL' and note_id = (select id from everything_notes where x_note_id = '9001'))
     from x_tweet_notes('{1001}')) as an_x_note_votes_on_its_twin,
  (select array_agg(note) from x_tweet_notes('{2001}')) = '{"A note on the tweet. https://example.org/one https://example.org/two"}' as published_only_with_each_source_once,
  (select count(*) = 0 from x_tweet_notes('{1003,2003,2004,2006,nonsense}')) as nothing_for_unsubmitted_flagged_or_unnoted,
  (select count(*) = 2 from x_tweet_notes('{1001,1001,2001}')) as a_repeated_id_answers_once,
  (select count(*) = 0 from x_tweet_notes((select array_agg('0'::text) from generate_series(1, 100)) || '{1001}')) as only_the_first_100_ids,
  has_function_privilege('anon', 'x_tweet_note_ids(timestamptz)', 'execute')
    and has_function_privilege('anon', 'x_tweet_notes(text[])', 'execute') as anon_can_call,
  not has_table_privilege('anon', 'notes', 'select') as anon_cannot_read_the_table;
