-- Drops the submission claims and the posting-limit drawer's data (GOO-941).
--
-- Migrations 093 and 100 let the first account's X run and the Signal bot
-- share X's writing limit. Each submission took a claim first, and the claims
-- also guessed the limit. On 2026-12-10 X added an endpoint that tells a
-- writer its real limit, and the X run and the Signal bot are gone. Nothing
-- takes a claim any more, so the claim tables and their functions go.
--
-- Every note that was submitted still has its row in notes and its run in
-- pipeline_runs. The 3,962 claims add nothing to those rows except the
-- bookkeeping of the shared limit.
--
-- review_dashboard_posting_notes of migration 073 fed the review dashboard's
-- posting-limit drawer, which modelled the first account's limit. The drawer
-- is gone too.

drop function if exists public.claim_note_submission(text, text);
drop function if exists public.finish_note_submission_claim(uuid, text, text, text);
drop function if exists public.get_note_submission_capacity();
drop function if exists public.queue_signal_submission(text);
drop function if exists public.cancel_signal_submission(text);
drop function if exists public.review_dashboard_posting_notes();

drop table if exists public.signal_submission_queue;
drop table if exists public.note_submission_claims;
