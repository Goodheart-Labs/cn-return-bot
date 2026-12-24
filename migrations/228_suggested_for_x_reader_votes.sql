-- 228: "Suggested for X" needs three Helpful votes from readers.
--
-- Migrations 175 and 176 suggested a note with a crowd chance of 0.74, which
-- two Helpful votes reach, and counted Jim's and Nathan's own votes. On
-- 2026-12-24, 34 notes qualified; 30 of them had fewer than three Helpful
-- votes from anyone but Jim and Nathan, and 2 had none. Two of the five shown
-- were among the 30.
--
-- Nathan, 2026-12-24, on which notes go to X: "Yeah don't send contested
-- things. Also maybe we could just go for more confident ones".
--
-- The rule now: at least three Helpful votes from readers, and Not helpful
-- votes at most a quarter of the readers' votes. A reader is any voter who is
-- not Jim or Nathan. The most readers' Helpful votes come first. The other
-- parts stay as in 176: no X mark, an original note, not stale, no Not helpful
-- from Jim or Nathan, and on the leaderboard or written in the last 14 days.
-- Three notes qualified on 2026-12-24, so the list is often shorter than five
-- and sometimes empty. That is the point: an empty list means no note is
-- confident enough yet.
--
-- Undo: run migrations/176_suggested_for_x_per_post.sql again.

create or replace function everything_x_suggestions() returns table (note_id uuid)
language sql stable security definer set search_path = public as $$
  select n.id
    from everything_notes n
    join lateral (
      select count(*) filter (where v.vote > 0) as helpful,
             count(*) filter (where v.vote < 0) as not_helpful,
             count(*) as votes
        from everything_votes v
       where v.note_id = n.id and everything_reviewer_of(v.voter_id) is null
    ) readers on true
    left join everything_best_notes b on b.note_id = n.id
   where n.status <> 'hidden'
     and n.claim_id is not null
     and n.improved_from_note_id is null
     and n.feed_band is distinct from 'stale'
     and (b.note_id is not null or n.created_at >= now() - interval '14 days')
     and readers.helpful >= 3
     and readers.not_helpful * 4 <= readers.votes
     and not exists (select 1 from everything_note_x_marks x where x.note_id = n.id)
     and not exists (
       select 1 from everything_votes v
        where v.note_id = n.id and v.vote < 0 and everything_reviewer_of(v.voter_id) is not null
     )
   order by readers.helpful desc, n.p_helpful desc nulls last, n.created_at desc
   limit 5;
$$;

notify pgrst, 'reload schema';
