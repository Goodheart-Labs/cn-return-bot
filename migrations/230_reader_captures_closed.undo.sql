-- Undoes migration 230. It puts every closed title and text back into the
-- public row first, so the pipeline keeps working, which also makes them
-- public again. Run it only to roll the fix back, and only after the services
-- run code that no longer writes text_captured.

drop trigger everything_items_close_capture on everything_items;
drop trigger everything_claims_no_captured_paragraph on everything_claims;
update everything_items i
   set title = c.title, full_text = case when i.full_text = '' then c.full_text else i.full_text end
  from everything_item_captures c
 where c.item_id = i.id and i.text_captured;

-- everything_post_for_notewriter as migration 184 wrote it.
create or replace function everything_post_for_notewriter(i everything_items) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object(
    'id', i.id, 'url', i.url, 'title', i.title, 'source', i.source,
    'creator', (select p.name from everything_projects p where p.id = i.project_id),
    'published_at', i.published_at, 'requested', i.list_requested,
    'text', i.full_text, 'caption_cues', i.caption_cues,
    'asked_passages', asked.passages,
    'only_asked_passages', jsonb_array_length(asked.passages) > 0 and i.checked_scope = 'page' and i.first_checked_at is not null)
    from (select everything_asked_passages(i.id) as passages) asked
$$;

-- everything_post_note as migration 184 wrote it.
create or replace function everything_post_note(p_notewriter text, p_item uuid, p_note jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare
  min_passage constant int := 20;
  max_passage constant int := 3000;
  max_note constant int := 1000;
  max_sources constant int := 8;
  max_source_field constant int := 1500;
  w everything_notewriters;
  i everything_items;
  v_passage text := btrim(coalesce(p_note ->> 'passage', ''));
  v_text text := btrim(coalesce(p_note ->> 'note', ''));
  v_sources jsonb := coalesce(p_note -> 'sources', '[]');
  v_start jsonb := coalesce(p_note -> 'start_seconds', 'null');
  v_end jsonb := coalesce(p_note -> 'end_seconds', 'null');
  v_length numeric;
  v_existing record;
  v_claim uuid := (p_note ->> 'claim')::uuid;
  v_claim_row everything_claims;
  v_note uuid;
begin
  if v_claim is not null then
    select * into v_claim_row from everything_claims c
     where c.id = v_claim and c.item_id = p_item and not exists (select 1 from everything_notes n where n.claim_id = c.id);
    if not found then
      raise exception 'Claim % is not a claim of post % without a note', v_claim, p_item using errcode = 'PT400';
    end if;
    v_passage := coalesce(nullif(v_passage, ''), btrim(coalesce(v_claim_row.context_quote, '')));
    if v_start = 'null' then v_start := coalesce(to_jsonb(v_claim_row.start_seconds), 'null'); end if;
    if v_end = 'null' then v_end := coalesce(to_jsonb(v_claim_row.end_seconds), 'null'); end if;
  end if;
  -- One note of a notewriter at a time, so two calls cannot both take the
  -- last note of the day.
  select * into w from everything_notewriters where id = p_notewriter for update;
  if not found then raise exception 'There is no notewriter %', p_notewriter using errcode = 'PT404'; end if;
  select * into i from everything_items where id = p_item;
  if not found or i.full_text is null then
    raise exception 'Common Notes has not read post %', p_item using errcode = 'PT404';
  end if;
  if w.notes_per_day is not null and (select count(*) from everything_notes n
                                        where n.notewriter_id = w.id and n.created_at > now() - interval '24 hours') >= w.notes_per_day then
    raise exception 'The notewriter % may post % notes in any 24 hours and has posted them', w.id, w.notes_per_day using errcode = 'PT429';
  end if;
  if length(v_passage) < min_passage or length(v_passage) > max_passage then
    raise exception 'A note needs the passage of the post it is about, % to % characters', min_passage, max_passage using errcode = 'PT400';
  end if;
  if position(btrim(regexp_replace(lower(v_passage), '\s+', ' ', 'g')) in regexp_replace(lower(i.full_text), '\s+', ' ', 'g')) = 0 then
    raise exception 'The passage is not in the post. Copy it exactly from the post''s text.' using errcode = 'PT400';
  end if;
  if v_text = '' or length(v_text) > max_note then
    raise exception 'A note needs its text, at most % characters', max_note using errcode = 'PT400';
  end if;
  if jsonb_typeof(v_sources) <> 'array' or jsonb_array_length(v_sources) not between 1 and max_sources
     or exists (select 1 from jsonb_array_elements(v_sources) s
                 where jsonb_typeof(s) <> 'object'
                    or coalesce(s ->> 'url', '') !~* '^https?://[^\s]+$'
                    or length(s ->> 'url') > max_source_field
                    or length(coalesce(s ->> 'quote', '')) > max_source_field
                    or length(coalesce(s ->> 'explanation', '')) > max_source_field) then
    raise exception 'A note needs 1 to % sources, each with a url that starts with http:// or https://, and no field over % characters', max_sources, max_source_field using errcode = 'PT400';
  end if;
  if jsonb_typeof(v_start) not in ('number', 'null') or jsonb_typeof(v_end) not in ('number', 'null') then
    raise exception 'start_seconds and end_seconds are whole seconds, or left out' using errcode = 'PT400';
  end if;
  if v_start <> 'null' or v_end <> 'null' then
    select max((c ->> 'end')::numeric) into v_length from jsonb_array_elements(coalesce(i.caption_cues, '[]')) c;
    if (v_start <> 'null' and ((v_start #>> '{}')::numeric <> trunc((v_start #>> '{}')::numeric) or (v_start #>> '{}')::numeric not between 0 and coalesce(ceil(v_length), 0)))
       or (v_end <> 'null' and ((v_end #>> '{}')::numeric <> trunc((v_end #>> '{}')::numeric) or (v_end #>> '{}')::numeric not between 0 and coalesce(ceil(v_length), 0)))
       or (v_start <> 'null' and v_end <> 'null' and (v_end #>> '{}')::numeric < (v_start #>> '{}')::numeric) then
      raise exception 'Video timings are whole seconds from 0 to the video''s length (% seconds), and the end is not before the start', coalesce(ceil(v_length), 0) using errcode = 'PT400';
    end if;
  end if;
  -- The first note on a passage wins.
  select n.notewriter_id, n.author_id, n.author_name into v_existing
    from everything_claims c join everything_notes n on n.claim_id = c.id
   where c.item_id = i.id and everything_passages_overlap(coalesce(c.context_quote, c.claim), v_passage)
     and c.id is distinct from v_claim
   order by (n.notewriter_id is not distinct from w.id) desc, n.created_at
   limit 1;
  if found then
    return jsonb_build_object('kind', 'not_posted', 'own', v_existing.notewriter_id is not distinct from w.id,
      'reason', case
        when v_existing.notewriter_id is not distinct from w.id then 'You already wrote a note on this passage'
        when v_existing.author_id is not null then coalesce(v_existing.author_name, 'A person') || ' already wrote a note on this passage'
        else 'Another notewriter already wrote a note on this passage' end);
  end if;
  if v_claim is null then
    insert into everything_claims (item_id, claim, judgement, context_quote, context_url, start_seconds, end_seconds, status)
    values (i.id, left(v_passage, 300), 'notewriter', v_passage,
            coalesce(p_note ->> 'context_url', i.url),
            (v_start #>> '{}')::numeric::int, (v_end #>> '{}')::numeric::int, 'note')
    returning id into v_claim;
  end if;
  insert into everything_notes (claim_id, note, notewriter_id)
  values (v_claim, v_text, w.id)
  returning id into v_note;
  insert into everything_note_sources (note_id, url, quote, explanation, sort_order)
  select v_note, s ->> 'url', s ->> 'quote', s ->> 'explanation', (n - 1)::int
    from jsonb_array_elements(v_sources) with ordinality as t(s, n);
  return jsonb_build_object('kind', 'posted', 'note', v_note, 'claim', v_claim);
end;
$$;

-- everything_reserve as migration 188 wrote it.
create or replace function everything_reserve(w everything_notewriters, p_item uuid, p_at_most int) returns jsonb
language plpgsql set search_path = public as $$
declare
  i everything_items;
  v_counts record;
  r everything_reservations;
begin
  if p_at_most is null or p_at_most < 1 then
    raise exception 'at_most must be 1 or more' using errcode = 'PT400';
  end if;
  select * into i from everything_items where id = p_item for update;
  if not found then raise exception 'There is no post %', p_item using errcode = 'PT404'; end if;
  if i.full_text is null or (i.source = 'youtube' and i.caption_cues is null) then
    raise exception 'Common Notes has not read post % yet', p_item using errcode = 'PT404';
  end if;
  if i.flagged_at is not null then
    raise exception 'Post % was flagged by the image screen and cannot be checked', p_item using errcode = 'PT403';
  end if;
  if exists (select 1 from everything_reservations where item_id = i.id and notewriter_id = w.id and ended_at is null and deadline > now()) then
    raise exception 'You already hold post %. Finish or fail that reservation first.', p_item using errcode = 'PT409';
  end if;
  if w.max_open is not null and (select count(*) from everything_reservations
                                   where notewriter_id = w.id and ended_at is null and deadline > now()) >= w.max_open then
    raise exception 'The notewriter % may hold % posts at once and holds them. Finish or fail one first.', w.id, w.max_open using errcode = 'PT429';
  end if;
  -- An open reservation of this notewriter whose deadline passed blocks the
  -- unique index, so it ends now as expired.
  update everything_reservations set ended_at = now(), outcome = 'expired', reason = 'The deadline passed without an answer'
   where item_id = i.id and notewriter_id = w.id and ended_at is null;
  select * into v_counts from everything_item_reservation_counts(i.id, i.requested_since);
  if (case when w.outside then v_counts.everyone else v_counts.team end) >= p_at_most then
    return jsonb_build_object('kind', 'taken', 'reservations', case when w.outside then v_counts.everyone else v_counts.team end);
  end if;
  insert into everything_reservations (item_id, notewriter_id, place, requested, deadline)
  values (i.id, w.id, v_counts.everyone + 1, i.list_requested, now() + make_interval(mins => w.lease_minutes))
  returning * into r;
  return jsonb_build_object('kind', 'reserved', 'reservation', r.id, 'place', r.place, 'deadline', r.deadline,
                            'post', everything_post_for_notewriter(i));
end;
$$;

-- notewriter_api_post as migration 184 wrote it.
create or replace function notewriter_api_post(p_post uuid default null, p_url text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  w everything_notewriters := everything_notewriter_from_key();
  i everything_items;
begin
  if p_post is not null then
    select * into i from everything_items where id = p_post;
  else
    select * into i from everything_items where url = btrim(p_url) and full_text is not null order by created_at desc limit 1;
  end if;
  if not found or i.full_text is null then
    raise exception 'Common Notes has not read this post. Only posts it has read can get notes.' using errcode = 'PT404';
  end if;
  return everything_post_for_notewriter(i);
end;
$$;

drop function everything_items_close_capture();
drop function everything_claims_no_captured_paragraph();
drop function everything_item_text(everything_items);
drop function everything_item_title(everything_items);
alter table everything_items drop column text_captured;
drop table everything_item_captures;

notify pgrst, 'reload schema';
