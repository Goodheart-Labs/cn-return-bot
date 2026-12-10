-- Migration 220: the extension's cards on x.com show only notes an AI wrote.
--
-- The card under a tweet always says "Written by AI". A note a person wrote on
-- a tweet's page (everything_notes.author_id is set) would carry that label
-- too. So both functions of migration 214 now leave such notes out. Notes
-- written by the X notewriter, the Claude note writer, the pipeline and other
-- notewriters have no author_id and stay.
--
-- To undo it, apply the two functions of migration 214 again.

create or replace function x_tweet_note_ids(p_since timestamptz default null) returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct tweet_id), '{}')
    from (
      select n.tweet_id
        from notes n
       where n.submitted_at is not null
         and (p_since is null or n.submitted_at >= p_since)
      union all
      select everything_tweet_id(i.url)
        from everything_items i
        join everything_claims c on c.item_id = i.id
        join everything_notes en on en.claim_id = c.id
       where everything_tweet_id(i.url) is not null
         and i.flagged_at is null
         and en.status = 'published'
         and en.author_id is null
         and (p_since is null or en.created_at >= p_since)
    ) noted
   where tweet_id is not null;
$$;

create or replace function x_tweet_notes(p_tweet_ids text[])
returns table (tweet_id text, note_id uuid, note text, origin text, x_status text, written timestamptz)
language sql stable security definer set search_path = public as $$
  with asked as (select distinct id from unnest(p_tweet_ids[1:100]) id)
  select n.tweet_id, tw.id, tw.note, 'x', n.cn_status, n.submitted_at
    from asked
    join notes n on n.tweet_id = asked.id
    join everything_notes tw on tw.x_note_id = n.note_id
   where tw.status = 'published'
  union all
  select asked.id, en.id,
         en.note || coalesce((select ' ' || string_agg(d.url, ' ' order by d.first_at)
                                from (select s.url, min(s.sort_order) as first_at from everything_note_sources s where s.note_id = en.id group by s.url) d), ''),
         'commonnotes', null, en.created_at
    from asked
    join everything_items i on everything_tweet_id(i.url) = asked.id
    join everything_claims c on c.item_id = i.id
    join everything_notes en on en.claim_id = c.id
   where i.flagged_at is null
     and en.status = 'published'
     and en.author_id is null
   order by 1, 6;
$$;

notify pgrst, 'reload schema';
