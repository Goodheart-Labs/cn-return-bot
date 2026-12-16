-- 225: Jim and Nathan can comment on every note of the review page, not only
-- on Claude's.
--
-- Their shared review note (migration 147) sits on the Claude draft, so the
-- notes by the pipeline and by people, which the page lists since migration
-- 170, had no place for one. Those notes now keep theirs in a table of their
-- own. A Claude note keeps its review note on its draft.
--
-- Our notes on X (the twins of migration 164) take no review note. The rules
-- of the contest they are written for say that no person may review individual
-- notes (https://noteagents.org/faq.html, read 2026-12-16).

create table everything_review_notes (
  note_id uuid primary key references everything_notes(id) on delete cascade,
  text text not null,
  written_by text not null check (written_by in ('jim', 'nathan')),
  written_at timestamptz not null default now()
);
alter table everything_review_notes enable row level security;
revoke all on everything_review_notes from anon, authenticated;

comment on table everything_review_notes is
  'Jim''s and Nathan''s shared note on why a note without a Claude draft is good or bad. A Claude note has it in everything_claude_drafts.review_note.';

-- As in migration 147, for any entry of the review page: p_draft is the id of
-- a Claude draft or of a note without one. An empty text clears the note.
create or replace function everything_claude_set_review_note(p_draft uuid, p_text text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := everything_claude_actor(null);
  d everything_claude_drafts;
  v_text text := nullif(trim(p_text), '');
  v_note text;
  v_item uuid;
  v_previous text;
begin
  select * into d from everything_claude_drafts where id = p_draft for update;
  if found then
    update everything_claude_drafts
       set review_note = v_text, review_note_by = v_actor, review_note_at = now()
     where id = p_draft;
    insert into everything_claude_events (actor, type, draft_id, item_id, note_id, data)
    values (v_actor, 'review_note', d.id, d.item_id, d.note_id, jsonb_build_object('text', v_text, 'previous', d.review_note, 'note', d.note));
    return;
  end if;
  select n.note, c.item_id into v_note, v_item
    from everything_notes n join everything_claims c on c.id = n.claim_id
   where n.id = p_draft for update of n;
  if not found then raise exception 'There is no note %', p_draft; end if;
  select text into v_previous from everything_review_notes where note_id = p_draft;
  if v_text is null then
    delete from everything_review_notes where note_id = p_draft;
  else
    insert into everything_review_notes (note_id, text, written_by) values (p_draft, v_text, v_actor)
    on conflict (note_id) do update set text = excluded.text, written_by = excluded.written_by, written_at = now();
  end if;
  insert into everything_claude_events (actor, type, item_id, note_id, data)
  values (v_actor, 'review_note', v_item, p_draft, jsonb_build_object('text', v_text, 'previous', v_previous, 'note', v_note));
end;
$$;

-- As in migration 170, with the review note of a note without a draft.
create or replace function everything_review_entries(p_ids uuid[] default null)
returns table (
  id uuid,
  draft_id uuid,
  note_id uuid,
  item_id uuid,
  source text,
  passage text,
  claim text,
  context_paragraph text,
  kind text,
  outcome text,
  note text,
  reasoning text,
  sources jsonb,
  status text,
  verdict text,
  reviewed_by text,
  reviewed_at timestamptz,
  posted_as text,
  created_at timestamptz,
  proposed_note text,
  proposed_sources jsonb,
  review_note text,
  review_note_by text,
  review_note_at timestamptz
)
language sql stable security definer set search_path = public as $$
  with reviewers as (
    select u.id, a.reviewer
      from auth.users u
      join everything_admins a on a.email = lower(u.email)
     where a.reviewer is not null
  ),
  notes as materialized (
    select n.*
      from everything_notes n
     where n.claim_id is not null
       and n.status <> 'hidden'
       and (p_ids is null or n.id = any (p_ids))
       and not exists (select 1 from everything_claude_drafts d where d.note_id = n.id)
  ),
  reviews as (
    select v.note_id,
           bool_or(v.vote > 0) as any_helpful,
           bool_or(v.vote < 0) as any_not_helpful,
           (array_agg(r.reviewer order by v.updated_at desc))[1] as last_reviewer,
           max(v.updated_at) as last_at
      from everything_votes v
      join reviewers r on r.id = v.voter_id
     where v.vote <> 0 and v.note_id in (select id from notes)
     group by v.note_id
  ),
  verdicts as (
    select r.*,
           case
             when r.any_helpful and r.any_not_helpful then null
             when r.any_helpful then 'approved'
             when r.any_not_helpful then 'disapproved'
           end as verdict
      from reviews r
  ),
  source_lists as (
    select s.note_id,
           jsonb_agg(jsonb_build_object('url', s.url, 'quote', coalesce(s.quote, ''), 'explanation', coalesce(s.explanation, '')) order by s.sort_order) as sources
      from everything_note_sources s
     where s.note_id in (select id from notes)
     group by s.note_id
  )
  select d.id, d.id, d.note_id, d.item_id, 'claude',
         d.passage, d.claim, d.context_paragraph, d.kind, d.outcome, d.note, d.reasoning, d.sources,
         d.status, d.verdict, d.reviewed_by, d.reviewed_at, d.posted_as, d.created_at,
         d.proposed_note, d.proposed_sources, d.review_note, d.review_note_by, d.review_note_at
    from everything_claude_drafts d
   where p_ids is null or d.id = any (p_ids)
  union all
  select n.id, null, n.id, c.item_id,
         case when n.author_id is null then 'pipeline' else 'human' end,
         coalesce(c.context_quote, ''), c.claim, c.context_paragraph, null, 'note', n.note, null,
         coalesce(sl.sources, '[]'::jsonb),
         'posted', v.verdict,
         case when v.verdict is not null then v.last_reviewer end,
         case when v.verdict is not null then v.last_at end,
         case when n.author_id is null then 'ai' else (select r.reviewer from reviewers r where r.id = n.author_id) end,
         n.created_at,
         null, null, rn.text, rn.written_by, rn.written_at
    from notes n
    join everything_claims c on c.id = n.claim_id
    left join verdicts v on v.note_id = n.id
    left join source_lists sl on sl.note_id = n.id
    left join everything_review_notes rn on rn.note_id = n.id;
$$;

notify pgrst, 'reload schema';
