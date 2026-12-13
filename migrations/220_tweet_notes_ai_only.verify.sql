-- Checks for migration 220. Run it after the migration on the fixture
-- (220_tweet_notes_ai_only.fixture.sql). It changes nothing. Every value
-- should be true. The first check also holds on production.
select
  not exists (
    select 1
      from x_tweet_notes(x_tweet_note_ids()) t
      join everything_notes en on en.id = t.note_id
     where en.author_id is not null
  ) as no_note_a_person_wrote_is_shown,
  (select array_agg(id order by id) from unnest(x_tweet_note_ids()) id) = '{1001,1002,2001}' as a_tweet_only_a_person_noted_is_not_listed,
  (select array_agg(note) from x_tweet_notes('{2001}')) = '{"A note on the tweet. https://example.org/one https://example.org/two"}' as the_ai_note_beside_it_stays;
