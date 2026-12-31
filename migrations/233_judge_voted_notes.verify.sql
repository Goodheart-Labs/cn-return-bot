-- Checks for migration 233. It changes nothing. Every value should be true.
-- Anon cannot call the function, and it offers only posted notes of the
-- window that have no judgement for their text and have a Helpful vote.
select not has_function_privilege('anon', 'everything_drafts_to_judge(int)', 'execute') as anon_locked_out,
       has_function_privilege('service_role', 'everything_drafts_to_judge(int)', 'execute') as runner_may_call,
       not exists (select 1 from everything_drafts_to_judge(14) t
                     join everything_claude_drafts d on d.id = t.draft_id
                    where d.status <> 'posted' or d.outcome <> 'note' or d.created_at <= now() - interval '14 days'
                       or not exists (select 1 from everything_votes v where v.note_id = d.note_id and v.vote > 0)
                       or exists (select 1 from everything_claude_judgements j where j.draft_id = d.id and j.note = d.note)) as offers_only_unjudged_notes_with_a_helpful_vote,
       (select count(*) from everything_drafts_to_judge(0)) = 0 as empty_window_offers_nothing;
