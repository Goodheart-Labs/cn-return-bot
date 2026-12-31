-- Undoes migration 233: the list as migration 226 wrote it, every unjudged
-- posted note on a post a reader has opened.
create or replace function everything_drafts_to_judge(p_days int default 14)
returns table (draft_id uuid)
language sql stable set search_path = public as $$
  select d.id
    from everything_claude_drafts d
   where d.outcome = 'note' and d.status = 'posted'
     and d.created_at > now() - make_interval(days => p_days)
     and d.item_id in (select v.item_id from everything_link_visits v where v.item_id is not null)
     and not exists (select 1 from everything_claude_judgements j where j.draft_id = d.id and j.note = d.note)
   order by d.created_at desc
$$;

revoke all on function everything_drafts_to_judge(int) from public, anon, authenticated;
grant execute on function everything_drafts_to_judge(int) to service_role;
