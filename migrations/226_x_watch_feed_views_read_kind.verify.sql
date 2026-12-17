-- Checks for migration 226. Run it after the migration. It changes nothing.
-- Every value should be true.
select
  (select attnotnull from pg_attribute where attrelid = 'x_watch_feed_views'::regclass and attname = 'read_kind') as read_kind_is_required,
  not exists (select 1 from x_watch_feed_views where read_kind <> 'walk' and walked_at < '2026-12-17') as old_rows_are_walks,
  exists (select 1 from pg_constraint where conrelid = 'x_watch_feed_views'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%first_page%') as read_kind_is_checked;
