-- The reader rule also lists again a post whose item exists but was never
-- checked (Common Notes writer steward, 2026-12-07).
--
-- Migration 183 takes only pages without an item. A post the walk added but
-- no notewriter reached while it was dated today or yesterday leaves the list
-- for good, however many readers open it later. In the 21 days to 2026-12-07,
-- 34 posts with text, 3 or more readers and no reservation ever sat like
-- that (130 first visits by a reader): 14 Substack, 19 YouTube, 1 LessWrong.
-- Such a page now counts like a page without an item when its every item is
-- queued, never finished (first_checked_at null), not listed, and has what
-- the list needs (its text, and a video its caption timings). cn-walk sets
-- demanded_at on it, which lists it through the next day by the list trigger,
-- under the same bars and daily caps (src/everything/demandQueue.ts).
-- A checked, failed or listed item still keeps its page out, and a page is
-- still taken once (everything_demand_queued).
--
-- ORDER: before or after the code. Without the code an offered page with an
-- item is recorded as not queued and left alone, as before.
-- UNDO: run the function of migration 183 again.

create or replace function everything_demanded_pages(p_text_readers int, p_youtube_readers int, p_limit int default 50)
returns table (page_url text, feed_url text, kind text, readers int)
language sql stable set search_path = public as $$
  with pages as (
    select regexp_replace(v.page_url, '/comments$', '') as page_url,
           mode() within group (order by v.feed_url) as feed_url,
           count(distinct v.reader_hash)::int as readers
      from everything_link_visits v
     where v.visited_at > now() - interval '7 days'
       and v.reader_hash is not null
     group by 1
  ), kinds as (
    select p.*,
           case
             when p.page_url like 'https://www.youtube.com/watch?v=%' then 'youtube'
             when p.page_url ~* 'shortform$' then null
             when p.page_url ~* '^https?://[^/]+/p/[^/]+$' then 'text'
             when p.page_url ~* '^https?://(www\.)?(lesswrong\.com|alignmentforum\.org|forum\.effectivealtruism\.org)/posts/[^/]+/[^/]+$' then 'text'
           end as kind
      from pages p
  ), wanted as (
    select k.*, row_number() over (partition by k.kind order by k.readers desc, k.page_url) as place
      from kinds k
     where k.readers >= case k.kind when 'text' then p_text_readers when 'youtube' then p_youtube_readers end
       and not exists (select 1 from everything_demand_queued q where q.page_url = k.page_url)
       and not exists (select 1 from everything_items i where everything_visit_page(i.url) = k.page_url
                         and not (i.status = 'queued' and i.first_checked_at is null and not i.list_open
                                  and i.full_text is not null and (i.source <> 'youtube' or i.caption_cues is not null)))
  )
  select w.page_url, w.feed_url, w.kind, w.readers
    from wanted w
   where w.place <= p_limit
   order by w.readers desc, w.page_url;
$$;
comment on function everything_demanded_pages(int, int, int) is
  'Pages with no item, or whose every item is queued, never checked, not listed and has its text (a video its captions), that at least p_text_readers (text posts) or p_youtube_readers (videos) different readers opened in the last 7 days, most readers first, at most p_limit of each kind, each with the feed most of its visits named. A null bar leaves that kind out. Pages in everything_demand_queued are left out (GOO-793, migration 211).';
