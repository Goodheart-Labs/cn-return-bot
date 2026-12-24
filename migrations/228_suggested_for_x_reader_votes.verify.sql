-- Checks for migration 228 against the live data. It only reads. Each column
-- should be true; a false one names the part of the rule a suggestion breaks.
with s as (
  select n.*, b.note_id is not null as on_leaderboard,
         (select count(*) from everything_votes v where v.note_id = n.id and v.vote > 0 and everything_reviewer_of(v.voter_id) is null) as reader_helpful,
         (select count(*) from everything_votes v where v.note_id = n.id and v.vote < 0 and everything_reviewer_of(v.voter_id) is null) as reader_not_helpful,
         (select count(*) from everything_votes v where v.note_id = n.id and everything_reviewer_of(v.voter_id) is null) as reader_votes
    from everything_x_suggestions() x
    join everything_notes n on n.id = x.note_id
    left join everything_best_notes b on b.note_id = n.id
)
select
  (select count(*) <= 5 from s) as at_most_five,
  not exists (select 1 from s join everything_note_x_marks m on m.note_id = s.id) as none_marked_on_x,
  not exists (select 1 from s where status = 'hidden' or claim_id is null or improved_from_note_id is not null or feed_band = 'stale') as all_live_originals,
  not exists (
    select 1 from s join everything_votes v on v.note_id = s.id
     where v.vote < 0 and everything_reviewer_of(v.voter_id) is not null
  ) as no_team_not_helpful,
  not exists (select 1 from s where reader_helpful < 3) as all_have_three_reader_helpful,
  not exists (select 1 from s where reader_not_helpful * 4 > reader_votes) as none_contested,
  not exists (select 1 from s where not on_leaderboard and created_at < now() - interval '14 days') as all_on_leaderboard_or_recent,
  (select count(*) from everything_review_field_rows(null, everything_item_views()) f where f.suggested_x)
    = (select count(*) from s) as review_page_marks_them;
