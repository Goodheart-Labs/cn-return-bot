-- The score history of cn-x-watch without a scan of every reading (GOO-931).
--
-- x_watch_best_scores of migration 203 grouped every reading of the last
-- 9 days by post on each call. Migration 203 expected about 700 posts a walk.
-- By 2026-12-08 the WSDM Cup feed held about 2,770 posts a walk, so each call
-- read about 2.8 million rows and took 9 to 18 seconds. From 07:11 UTC that day
-- it often hit the statement timeout, and each such tick of the feed watcher
-- handed over no posts.
--
-- This migration keeps one row per post of the feed, with the walk that first
-- held it and the best views to come it ever had. A trigger on
-- x_watch_feed_views keeps these rows up to date with every insert, so the
-- readings stay the only thing the feed watcher writes. x_watch_best_scores
-- now reads only the posts that arrived since p_since, a few thousand rows,
-- and gives the same result as before.
--
-- Only the service role writes and reads this table, so the anon and
-- authenticated roles get nothing.

create table x_watch_feed_posts (
  x_account text not null check (x_account in ('stilt', 'wsdm')),
  -- tweet_id is a bigint, as in x_watch_feed_views. Read it as text, because
  -- JSON would round it.
  tweet_id bigint not null,
  -- The walked_at of the first walk that held the post.
  first_seen timestamptz not null,
  -- The highest views_to_come of all its readings. It is null while none of
  -- its readings had a prediction.
  best_score double precision,
  primary key (x_account, tweet_id)
);

-- x_watch_best_scores finds the posts that arrived since p_since through this
-- index.
create index x_watch_feed_posts_first_seen on x_watch_feed_posts (x_account, first_seen);

alter table x_watch_feed_posts enable row level security;
revoke all on x_watch_feed_posts from anon, authenticated;

-- Folds a batch of readings into x_watch_feed_posts. The feed watcher inserts
-- a walk in chunks of up to 1,000 readings, and this runs once per chunk.
-- A post's row is written only when the batch moves its first sighting earlier
-- or raises its best score. Most readings do neither, so most rows stay
-- untouched.
create function x_watch_feed_posts_fold() returns trigger
language plpgsql
as $$
begin
  insert into x_watch_feed_posts as post (x_account, tweet_id, first_seen, best_score)
  select x_account, tweet_id, min(walked_at), max(views_to_come)
  from new_readings
  group by x_account, tweet_id
  on conflict (x_account, tweet_id) do update set
    first_seen = least(post.first_seen, excluded.first_seen),
    best_score = greatest(post.best_score, excluded.best_score)
  where excluded.first_seen < post.first_seen
     or excluded.best_score > coalesce(post.best_score, '-infinity');
  return null;
end;
$$;

-- The trigger exists before the backfill below. A walk stored while this
-- migration runs therefore waits for the migration's lock and is folded in
-- afterwards, so no reading is missed.
create trigger x_watch_feed_posts_fold
after insert on x_watch_feed_views
referencing new table as new_readings
for each statement execute function x_watch_feed_posts_fold();

insert into x_watch_feed_posts (x_account, tweet_id, first_seen, best_score)
select x_account, tweet_id, min(walked_at), max(views_to_come)
from x_watch_feed_views
group by x_account, tweet_id;

-- The posts that came into the account's feed since p_since, each with the
-- best prediction it had, best first. It gives the same result as the function
-- of migration 203.
--
-- A post counts from its first reading, and only if it ever had a positive
-- prediction. The first walk of the scan holds the posts that were already in
-- the feed. They did not arrive then, so they are left out, and history_from is
-- that walk while it is less than 7 days old. history_from is null while there
-- is no walk.
--
-- A post with a positive prediction is under 48 hours old, so its first
-- reading is at most 48 hours before. That is why the scan starts 48 hours
-- before p_since. Only the first walk of the scan comes from
-- x_watch_feed_views, through the start of its primary key. The posts come
-- from x_watch_feed_posts.
create or replace function x_watch_best_scores(p_account text, p_since timestamptz)
returns table (history_from timestamptz, best_scores double precision[])
language sql
stable
as $$
  with bounds as (
    select min(walked_at) as first_walk, greatest(p_since, min(walked_at)) as history_from
    from x_watch_feed_views
    where x_account = p_account and walked_at >= p_since - interval '48 hours'
  )
  select
    case when b.first_walk is null then null else b.history_from end,
    coalesce(
      (select array_agg(p.best_score order by p.best_score desc)
       from x_watch_feed_posts p
       where p.x_account = p_account
         and p.first_seen > b.first_walk
         and p.first_seen >= b.history_from
         and p.best_score > 0),
      '{}')
  from bounds b;
$$;

notify pgrst, 'reload schema';
