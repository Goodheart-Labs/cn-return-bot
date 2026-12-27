-- The first-page reads of the WSDM feed watcher go into x_watch_feed_views too
-- (GOO-1001, wsdm-notewriter).
--
-- Until now every row of x_watch_feed_views came from a walk: a read of the
-- whole feed every 10 minutes. From now on the feed watcher also reads the
-- first page of the feed, about 100 of the newest posts, once a minute between
-- walks, in both of its feed modes. It stores those readings here as well, so
-- that the view counts of new posts are known minute by minute. A first-page
-- read stores its start time in walked_at, as a walk does.
--
-- read_kind says which read a row comes from. Every older row comes from a
-- walk, so the default fills them. A query that wants whole walks only, such
-- as a replay of the feed, must now filter on read_kind = 'walk'.
--
-- The trigger of migration 213 folds the first-page readings into
-- x_watch_feed_posts like any other reading. A post's first_seen can therefore
-- be the first-page read that showed it first, up to 9 minutes before the walk
-- that would have.
--
-- A constant default adds the column without rewriting the table. The check
-- still reads the old rows once, about 7.4 million on 2026-12-17, which holds
-- the watcher's next insert back for a few seconds.

alter table x_watch_feed_views
  add column read_kind text not null default 'walk' check (read_kind in ('walk', 'first_page'));

notify pgrst, 'reload schema';
