-- Checks for migration 213. Run it after the migration. It changes nothing,
-- because it runs in a transaction that it rolls back. Every value should be
-- true. On production the comparison with x_watch_feed_views reads the whole
-- table, which takes a few seconds.
begin;

-- One more walk, half of it new posts and half of it known posts with a
-- higher score, to check the trigger as well as the backfill.
insert into x_watch_feed_views (x_account, walked_at, tweet_id, observed_at, impressions, feed_rank, views_to_come)
select 'wsdm', now(), tweet_id, now(), 0, row_number() over (), best_score + 1
from x_watch_feed_posts
where x_account = 'wsdm' and best_score is not null
order by first_seen desc
limit 5;
insert into x_watch_feed_views (x_account, walked_at, tweet_id, observed_at, impressions, feed_rank, views_to_come)
values ('wsdm', now(), 1, now(), 0, 6, 42), ('wsdm', now(), 2, now(), 0, 7, null);

select
  (select relrowsecurity from pg_class where relname = 'x_watch_feed_posts') as row_level_security_on,
  not has_table_privilege('anon', 'x_watch_feed_posts', 'select') as anon_cannot_read,
  not has_table_privilege('authenticated', 'x_watch_feed_posts', 'insert') as authenticated_cannot_write,
  has_table_privilege('service_role', 'x_watch_feed_posts', 'insert, update') as service_role_can_write,
  not has_function_privilege('anon', 'x_watch_best_scores(text, timestamptz)', 'execute') as anon_cannot_call,
  has_function_privilege('service_role', 'x_watch_best_scores(text, timestamptz)', 'execute') as service_role_can_call,
  (select best_scores = '{}' and history_from is null from x_watch_best_scores('nobody', now())) as no_walk_gives_nothing,
  not exists (
    (select x_account, tweet_id, min(walked_at), max(views_to_come) from x_watch_feed_views group by x_account, tweet_id)
    except
    (select x_account, tweet_id, first_seen, best_score from x_watch_feed_posts)
  ) and (select count(*) from x_watch_feed_posts) = (select count(*) from (select distinct x_account, tweet_id from x_watch_feed_views) d)
    as posts_match_readings;

rollback;
