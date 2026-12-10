-- A miniature of production for migration 213: the roles, Supabase's default
-- grants, migration 203 and a few walks of two accounts. The verify file then
-- inserts a further walk, so it checks both the backfill and the trigger.
--
--   sudo docker run -d --rm --name cn-migration-test -e POSTGRES_PASSWORD=test -p 55432:5432 postgres:17
--   PSQL="psql -h 127.0.0.1 -p 55432 -U postgres -v ON_ERROR_STOP=1 -q"   (with PGPASSWORD=test)
--   $PSQL -f migrations/213_x_watch_feed_posts.fixture.sql
--   $PSQL --single-transaction -f migrations/213_x_watch_feed_posts.sql
--   $PSQL -f migrations/213_x_watch_feed_posts.verify.sql
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
grant usage on schema public to anon, authenticated, service_role;
-- Supabase grants every new table and function to all three roles.
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;

\i migrations/203_x_watch_feed_views.sql

-- Walks every 10 minutes for 10 days. Post n arrives in walk n and stays in
-- the feed for 6 walks. Its views to come rise and then fall, and every
-- seventh post never gets a positive prediction.
insert into x_watch_feed_views (x_account, walked_at, tweet_id, observed_at, impressions, feed_rank, views_to_come)
select
  account,
  walk_time,
  post,
  walk_time,
  post * 10,
  (post % 1000) + 1,
  case when walk = post then null
       when post % 7 = 0 then 0
       else (post % 97) * 1000 - abs(walk - post - 3) * 500 end
from (values ('wsdm'), ('stilt')) as accounts (account),
     generate_series(0, 1439) as walk,
     lateral (select timestamptz '2026-11-28 00:00:00+00' + walk * interval '10 minutes' as walk_time) t,
     generate_series(greatest(0, walk - 5), walk) as post
where account = 'wsdm' or walk < 400;
