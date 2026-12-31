-- The note judge reads only notes that have a Helpful vote (Common Notes
-- writer steward, 2026-12-31).
--
-- Since migration 226 the judge read every note on a post a reader had opened.
-- The writer's new model writes 3.6 notes a post where the old one wrote 1.6,
-- and more posts get opened, so the judge went from about 130 runs a day
-- ($42) to 215 to 505 a day from 12-26 to 12-30 ($78 to $181 at API prices,
-- $0.36 a run), beside $178 to $315 a day of post checks on the same devbox
-- plan. Only 10% to 20% of those judged notes have a Helpful vote.
--
-- Its numbers are read in two places: the review page, and the notes
-- suggested for X (migration 176, src/postable-notes/candidates.ts). All 31
-- notes posted on X in the 45 days to 2026-12-31 had a Helpful vote from a
-- public reader before they were marked, the latest of them an hour before;
-- none was found by the judge alone. Of 703 notes under 14 days old that the
-- judge scored 0.74 or more, 132 have a Helpful vote and none of the other
-- 571 was marked for X.
--
-- everything_drafts_to_judge now lists the posted notes of the last p_days
-- that have no judgement for their current text and at least one Helpful vote
-- from anyone. A note is listed once it gets its first Helpful vote, and the
-- runner asks every few minutes (src/claude-notes/jobs/judge.ts). A note
-- without a Helpful vote keeps an empty P(helpful) on the review page and is
-- suggested for X only once the crowd rates it.
--
-- ORDER: any. Nothing else calls the function, and the code does not change.
-- UNDO: 233_judge_voted_notes.undo.sql.

create or replace function everything_drafts_to_judge(p_days int default 14)
returns table (draft_id uuid)
language sql stable set search_path = public as $$
  select d.id
    from everything_claude_drafts d
   where d.outcome = 'note' and d.status = 'posted'
     and d.created_at > now() - make_interval(days => p_days)
     and exists (select 1 from everything_votes v where v.note_id = d.note_id and v.vote > 0)
     and not exists (select 1 from everything_claude_judgements j where j.draft_id = d.id and j.note = d.note)
   order by d.created_at desc
$$;

revoke all on function everything_drafts_to_judge(int) from public, anon, authenticated;
grant execute on function everything_drafts_to_judge(int) to service_role;
