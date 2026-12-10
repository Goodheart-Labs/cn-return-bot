-- Migration 214: the notes on a tweet, for the extension's cards on x.com.
--
-- The extension draws a Common Notes card under a tweet we have a note on.
-- Two kinds of note can sit on a tweet: a note our X notewriter submitted to
-- X (a row of notes, which readers vote on through its twin in
-- everything_notes, migration 164), and a Common Notes note on a post whose
-- page is the tweet (a reader asked for it to be checked). Both come out of
-- the same two functions here, so the extension has one path for them.
--
-- 1. everything_tweet_id: the tweet a page address is, and an index on it.
-- 2. x_tweet_note_ids: the tweets that have a note. The extension keeps this
--    list on the device and decides there whether a tweet has a note, so a
--    tweet without one is never sent to us.
-- 3. x_tweet_notes: the notes on some tweets.
--
-- Nothing here changes a row. To undo it:
--   drop function x_tweet_notes(text[]); drop function x_tweet_note_ids(timestamptz);
--   drop index everything_items_tweet_id; drop function everything_tweet_id(text);

-- 1. The tweet id in the address of a tweet's page on x.com or twitter.com,
-- or null for any other address.
create function everything_tweet_id(p_url text) returns text
language sql immutable parallel safe as $$
  select substring(p_url from '^https?://(?:www\.|mobile\.)?(?:x|twitter)\.com/[^/?#]+/status/([0-9]{1,25})(?:[/?#]|$)');
$$;

create index everything_items_tweet_id on everything_items (everything_tweet_id(url))
  where everything_tweet_id(url) is not null;

-- 2. The id of every tweet that got a note since p_since, or of every tweet
-- with a note when p_since is null. One array, not rows, because the REST
-- layer cuts a result of rows at 1,000 without saying so.
create function x_tweet_note_ids(p_since timestamptz default null) returns text[]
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
         and (p_since is null or en.created_at >= p_since)
    ) noted
   where tweet_id is not null;
$$;

-- 3. The notes on the given tweets, oldest first within a tweet. note_id is
-- the row of everything_notes that takes the votes: the twin of an X note, or
-- the Common Notes note itself. x_status is X's own rating status of a note
-- we submitted there, and null for a Common Notes note. An X note carries its
-- links in its text. A Common Notes note gets the address of each of its
-- sources added once, as its card on the website shows it. At most 100 tweets
-- are answered per call.
create function x_tweet_notes(p_tweet_ids text[])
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
   order by 1, 6;
$$;

-- The extension calls both with the public key, signed in or not. Everything
-- they return is already public: the X notes on commonnotes.net/x-notewriter,
-- the Common Notes notes on their own pages.
revoke all on function x_tweet_note_ids(timestamptz), x_tweet_notes(text[]) from public;
grant execute on function x_tweet_note_ids(timestamptz), x_tweet_notes(text[]) to anon, authenticated, service_role;

notify pgrst, 'reload schema';
