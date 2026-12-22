-- The note judge reads only notes on posts a reader has opened (Common Notes
-- writer steward, 2026-12-18).
--
-- The judge ran on every note the Claude note writer posted: 1,495 runs in the
-- 7 days to 2026-12-18, $506 at API prices. It shares the devbox's Claude plan
-- with the note writer there, and over 24 days each $100 of judging took about
-- 5.5 points of the plan's week, each $100 of anything else about 4.1. So the
-- judge used about 28 points of a week in which the writer's posts used 41.
--
-- Its numbers are read in two places: the review page, and the list of notes
-- that might be worth posting on X (src/postable-notes/candidates.ts). Half of
-- the notes of the last 14 days (1,587 of 3,168) are on posts no reader ever
-- opened. Of the 17 notes asked to be posted on X in the 30 days to
-- 2026-12-18, 16 were on a post a reader had opened before, all 17 had a
-- public Helpful vote before, and none was found by the judge alone on an
-- unopened post.
--
-- everything_drafts_to_judge lists the posted notes of the last p_days that
-- have no judgement for their current text and whose post has a visit. A note
-- on a post that gets its first reader later is listed from then on, so the
-- runner asks every few minutes (src/claude-notes/jobs/judge.ts).
--
-- ORDER: before the code. Nothing else calls the function.
-- UNDO: revert the code. The function can stay.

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
