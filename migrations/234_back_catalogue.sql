-- The back catalogue: when the post list has nothing for a notewriter, it may
-- take one stored post that was never checked (Nathan, 2026-12-31: "I think
-- we should keep going through the back catalogue of knonw creators").
--
-- cn-walk stores every post of a known creator from the 14 days before it
-- found them, and the list keeps a post only for the day after its date
-- (migration 199). A post no notewriter reached in that day stays stored and
-- unchecked: 5,633 on 2026-12-31 with their text, or a video's captions (4,378
-- videos, 1,182 Substack posts, 73 forum posts). Checking one needs no feed
-- read and no caption read.
--
-- What a check earns (spaces/nathan common-notes/probes/back_catalogue.sql,
-- pools as they stood on 2026-12-03, 12-10 and 12-17, different readers who
-- opened the post in the 14 days after): in the order below the first 100
-- posts drew 30 to 68 readers, the first 1,000 drew 9 to 17 per 100, the rest
-- 1 to 2 per 100. A new post draws about 87 per 100. Ordering by creator
-- first, as asked, drew 11 to 23 for the first 100, so the post's own readers
-- come first here.
--
-- notewriter_next_post_or_back_catalogue is notewriter_next_post, and only
-- when that answers queue_empty (the notewriter is due and no listed post
-- waits for it) does it reserve the top stored post and mark it
-- (back_catalogue_at) in the same transaction. So an old post never stands on the
-- list, a new post is always taken first, and the notewriter's own pace
-- (every_minutes) spaces old posts as it spaces new ones. A post is taken
-- once: a failed check leaves the mark, and the reader rule of migration 211
-- can still list the post.
--
-- Only a v1 host that asks for it calls this (src/claude-notes/queue.ts, the
-- file `back-catalogue` in its runs folder). cn-walk is not involved.
--
-- ORDER: before the code. Without the code nothing reads the column or calls
-- the functions.
-- UNDO: delete the switch file, or revert the code. The column and the
-- functions can stay.

alter table everything_items add column if not exists back_catalogue_at timestamptz;
comment on column everything_items.back_catalogue_at is
  'When a notewriter with nothing on its list took this stored, never-checked post from the back catalogue (migration 234). Null for a post never taken that way.';

create or replace function everything_back_catalogue_next() returns uuid
language sql stable set search_path = public as $$
  with visits as materialized (
    select distinct regexp_replace(v.page_url, '/comments$', '') as page_url, lower(v.feed_url) as feed_url, v.reader_hash
      from everything_link_visits v
     where v.visited_at > now() - interval '30 days' and v.reader_hash is not null
  ), opened as (
    select page_url, count(distinct reader_hash) as readers from visits group by 1
  ), creators as (
    select feed_url, count(distinct reader_hash) as readers from visits where feed_url is not null group by 1
  )
  select i.id
    from everything_items i
    join everything_projects p on p.id = i.project_id
    left join opened o on o.page_url = everything_visit_page(i.url)
    left join creators c on c.feed_url = lower(p.feed_url)
   where i.status = 'queued' and i.first_checked_at is null and not i.list_open
     and i.back_catalogue_at is null and i.list_team_count = 0
     and i.source in ('substack', 'youtube', 'lesswrong') and p.feed_url is not null
     and i.full_text is not null and (i.source <> 'youtube' or i.caption_cues is not null)
     and i.flagged_at is null and i.text_captured is not true
   order by coalesce(o.readers, 0) desc, coalesce(c.readers, 0) desc, coalesce(i.published_at, i.created_at::date) desc, i.id
   limit 1
$$;
comment on function everything_back_catalogue_next() is
  'The next post of the back catalogue: a known creator''s stored post that was never checked, reserved or listed again, is not on the list now, and has its text (a video its captions). Posts most different readers opened in the last 30 days first, then creators most readers opened, then newer (migration 234).';

create or replace function notewriter_next_post_or_back_catalogue(p_notewriter text) returns jsonb
language plpgsql set search_path = public as $$
declare
  v_answer jsonb := notewriter_next_post(p_notewriter);
  w everything_notewriters;
  v_item uuid;
  v_reserved jsonb;
begin
  if v_answer ->> 'reason' is distinct from 'queue_empty' then return v_answer; end if;
  select * into w from everything_notewriters where id = p_notewriter;
  -- Another notewriter may reserve the same post first, so it tries the next
  -- few. Only a post it did reserve is marked.
  for attempt in 1..3 loop
    v_item := everything_back_catalogue_next();
    exit when v_item is null;
    v_reserved := everything_reserve(w, v_item, 1);
    if v_reserved ->> 'kind' = 'reserved' then
      update everything_items set back_catalogue_at = now() where id = v_item;
      return everything_v1_post(v_reserved);
    end if;
  end loop;
  return v_answer;
end;
$$;
comment on function notewriter_next_post_or_back_catalogue(text) is
  'notewriter_next_post, and when that answers queue_empty, the top post of the back catalogue, marked and reserved for the notewriter (migration 234).';

revoke all on function everything_back_catalogue_next() from public, anon, authenticated;
revoke all on function notewriter_next_post_or_back_catalogue(text) from public, anon, authenticated;
grant execute on function everything_back_catalogue_next() to service_role;
grant execute on function notewriter_next_post_or_back_catalogue(text) to service_role;
