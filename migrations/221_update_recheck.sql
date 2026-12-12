-- Posts readers still open long after their check get one more check, for
-- what has happened since (Common Notes writer steward, 2026-12-12).
--
-- A post is checked once, within a day of publication, and then never again,
-- while readers keep arriving for weeks. In the 7 days to 2026-12-12, 53
-- checked posts each drew 3 or more readers who first opened them 3 or more
-- days after the check; 19 of those were checked 14 or more days before. A dry
-- run on 2026-12-11 rechecked 8 such posts with the question "what has
-- happened since": the 3 posts published 3 weeks or longer before got 4 sound
-- notes, the 5 published within 11 days got none. So the rule takes posts
-- whose check is at least p_days old.
--
-- everything_update_recheck_pages lists them. cn-walk
-- (src/everything/updateRecheck.ts) sets update_recheck_at on a few a day and
-- puts each back on the list as requested, the way src/everything/recheck.ts
-- does. The Claude note writer sees the mark and asks what has happened since
-- (src/claude-notes/prompts.ts). A post is taken once: the mark stays.
--
-- ORDER: before the code. Without the code nothing reads the column or calls
-- the function.
-- UNDO: set EVERYTHING_UPDATE_RECHECK_DAILY_CAP=0 for cn-walk, or revert the
-- code. The column and the function can stay.

alter table everything_items add column if not exists update_recheck_at timestamptz;
comment on column everything_items.update_recheck_at is
  'When cn-walk put this checked post back on the list to ask what has happened since it was published (migration 221). Null for a post never taken. A check that finished before this time is the one the recheck follows.';

create or replace function everything_update_recheck_pages(p_readers int, p_days int, p_limit int default 10)
returns table (id uuid, url text, readers int)
language sql stable set search_path = public as $$
  with fresh as (
    select v.item_id, v.reader_hash, min(v.visited_at) as first_seen
      from everything_link_visits v
     where v.visited_at > now() - interval '7 days'
       and v.item_id is not null and v.reader_hash is not null
     group by 1, 2
  ), late as (
    select f.item_id, count(*)::int as readers
      from fresh f
     where not exists (select 1 from everything_link_visits e
                        where e.item_id = f.item_id and e.reader_hash = f.reader_hash
                          and e.visited_at <= now() - interval '7 days')
     group by 1
  )
  select i.id, i.url, l.readers
    from late l join everything_items i on i.id = l.item_id
   where l.readers >= p_readers
     and i.status = 'done' and i.checked_scope = 'page' and i.full_text is not null
     and i.flagged_at is null and i.skip_reason is null and i.requested_since is null
     and i.update_recheck_at is null
     and i.processed_at < now() - make_interval(days => p_days)
   order by l.readers desc, i.id
   limit p_limit;
$$;

comment on function everything_update_recheck_pages(int, int, int) is
  'Whole posts whose check finished at least p_days ago, were not skipped or flagged, were never taken for an update recheck, and that at least p_readers readers opened for the first time in the last 7 days; most such readers first, at most p_limit (migration 221).';

revoke all on function everything_update_recheck_pages(int, int, int) from public, anon, authenticated;
grant execute on function everything_update_recheck_pages(int, int, int) to service_role;
