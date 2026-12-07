-- 210: a Claude judges every quoted passage that is no longer in its post
-- (GOO-911).
--
-- The daily job src/everything/spotChangedQuotes.ts reads every post again
-- that a note with a Helpful vote quotes. Until now it wrote what the post says
-- now only when the text on both sides of the passage was unchanged, and it
-- dropped every other change. Now every passage that is no longer in its post
-- gets a row in everything_quote_changes, with the post's text around the
-- passage as we stored it and as it reads now. The Claude note runner on the
-- devbox starts one Claude for each waiting row
-- (src/claude-notes/jobs/quoteChange.ts). The Claude answers with one of three
-- verdicts, and everything_judge_quote_change applies it:
--
-- - reworded: the passage means the same as before, so the note still
--   applies. The claim's context_quote becomes the new wording, so the
--   extension finds the passage on the page again. The old wording stays in
--   old_quote.
-- - corrected: the change makes the note no longer relevant. updated_quote
--   gets the new wording. The note's card then says what the post reads now,
--   the note is listed on commonnotes.net/corrections, and the extension stops
--   showing it.
-- - removed: the passage was taken out. updated_quote becomes the empty
--   string, because the post now says nothing in its place. Everything else is
--   the same as for a correction, and the card says the author removed the
--   passage.

create table everything_quote_changes (
  claim_id   uuid primary key references everything_claims (id) on delete cascade,
  old_quote  text not null,
  old_text   text not null,
  new_text   text not null,
  found_at   timestamptz not null default now(),
  verdict    text check (verdict in ('reworded', 'corrected', 'removed')),
  now_reads  text,
  reasoning  text,
  judged_at  timestamptz,
  check ((verdict is null) = (judged_at is null)),
  check ((verdict = 'removed') = (now_reads is null))
);

create index everything_quote_changes_waiting on everything_quote_changes (found_at) where verdict is null;

alter table everything_quote_changes enable row level security;
grant all on everything_quote_changes to service_role;

-- Saves the Claude's verdict on one waiting row and applies it to the claim.
create function everything_judge_quote_change(p_claim_id uuid, p_verdict text, p_now_reads text, p_reasoning text)
returns void language plpgsql security definer set search_path = public as $$
begin
  update everything_quote_changes
     set verdict = p_verdict, now_reads = p_now_reads, reasoning = p_reasoning, judged_at = now()
   where claim_id = p_claim_id and verdict is null;
  if not found then
    raise exception 'claim % has no quote change waiting for a verdict', p_claim_id;
  end if;
  if p_verdict = 'reworded' then
    update everything_claims set context_quote = p_now_reads where id = p_claim_id;
  else
    update everything_claims set updated_quote = coalesce(p_now_reads, '') where id = p_claim_id;
  end if;
end;
$$;
revoke all on function everything_judge_quote_change(uuid, text, text, text) from public;
grant execute on function everything_judge_quote_change(uuid, text, text, text) to service_role;

-- The passages the daily job reads again: on a text post, quoted by a visible
-- note with at least one Helpful vote, never marked as changed before, and
-- never handed to the judge.
create or replace function everything_quote_check_candidates()
returns table (claim_id uuid, item_id uuid, context_quote text, url text)
language sql stable security definer set search_path = public as $$
  select cl.id, i.id, cl.context_quote, i.url
    from everything_claims cl
    join everything_items i on i.id = cl.item_id
   where cl.context_quote is not null and cl.updated_quote is null and cl.quote_updated_at is null
     and i.source in ('substack', 'lesswrong') and i.full_text is not null
     and exists (select 1 from everything_notes n
                  where n.claim_id = cl.id and n.status <> 'hidden' and n.helpful_count >= 1)
     and not exists (select 1 from everything_quote_changes q where q.claim_id = cl.id);
$$;

notify pgrst, 'reload schema';
