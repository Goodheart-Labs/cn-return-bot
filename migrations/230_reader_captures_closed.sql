-- A reader's captured page text and title go to a closed table (CN-039).
--
-- "Check this page" and "Check this post" send the page's title and text.
-- Intake copied both into everything_items (title, full_text), which anyone
-- with the site's public key can read (policy anon_read_items, migration 050).
-- The claims of such a page also carried the paragraph around each quote
-- (everything_claims.context_paragraph), which is public the same way.
--
-- After this migration:
-- - everything_item_captures holds the title and text of every item whose
--   text a reader sent. It has row level security and no policy and no grant
--   to anon or authenticated, so only the service role and the functions
--   below read it.
-- - everything_items.text_captured marks such an item. A trigger on
--   everything_items moves whatever title and text are written to a marked
--   item into the closed table, whoever writes them, and leaves the public
--   row with no title and the empty string as its text. The empty string and
--   not null, because "full_text is not null" is how the post list, the
--   reservations and the walk tell that a post has been read (eight functions,
--   which stay as they are). The installed extensions ask for the full_text
--   column on every page lookup and no released version (0.5.0 to 0.7.2) reads
--   its value, so the column stays and the empty string is safe for them.
-- - A claim on a marked item never stores context_paragraph. Its quote, the
--   claim and the note stay public: they are what the reader asked us to
--   publish, and the extension needs the quote to find the passage.
-- - The notewriter API gives a marked item's title and text only to our own
--   notewriters. An outside notewriter is refused the post (403).
--   everything_post_note checks a note's passage against the closed text.
--
-- The code that sets text_captured is intake (src/everything/consumeRequests.ts).
-- Existing rows are not touched here: migration 231 marks them.
--
-- ORDER: after 229, and BEFORE the services deploy the code of this branch.
-- The new intake writes text_captured, which does not exist before this runs,
-- so every reader request would fail. Until that code is deployed, intake
-- still writes captured text to the public row; this migration alone closes
-- nothing. Run it with scripts/migrate.sh, which applies the file in one
-- transaction (psql --single-transaction); it must not be applied in parts.
-- UNDO: 230_reader_captures_closed.undo.sql. It first copies every closed
-- title and text back into everything_items, so run it only to roll back.


-- The four functions below are replaced from the text of migrations 184 and
-- 188. Stop if production's copies are not that text.
do $$
declare r record;
begin
  for r in select * from (values
      ('everything_post_for_notewriter', '1f63459b8d07569edd24e520c115d581'),
      ('everything_post_note', 'f7be9d667e8052fc4141ac7cf7a75aba'),
      ('everything_reserve', 'fd3ab9e0cfed143b9327e7598d43eff4'),
      ('notewriter_api_post', '072d0ab68ac6b7ec95a7876a22c92eef')) v(name, hash) loop  -- md5 of the function body, not a key. gitleaks:allow
    if (select md5(prosrc) from pg_proc where pronamespace = 'public'::regnamespace and proname = r.name) is distinct from r.hash then
      raise exception '% is not the function migration 230 was written against', r.name;
    end if;
  end loop;
end $$;

create table everything_item_captures (
  item_id    uuid primary key references everything_items (id) on delete cascade deferrable initially deferred,
  title      text,
  full_text  text,
  updated_at timestamptz not null default now()
);
comment on table everything_item_captures is
  'The title and text of a page as a reader''s device sent them (migration 230). Closed: no policy and no grant for anon or authenticated. The public row in everything_items has text_captured set, no title and the empty string as full_text.';
alter table everything_item_captures enable row level security;
revoke all on everything_item_captures from public, anon, authenticated;
grant all on everything_item_captures to service_role;

alter table everything_items add column text_captured boolean not null default false;
comment on column everything_items.text_captured is
  'True when the item''s text came from a reader''s device (a captured page or selected words). Its title and text are then in everything_item_captures, and this row has no title and the empty string as full_text (migration 230).';

-- An item's text and title wherever they are stored. For server code only.
create function everything_item_text(i everything_items) returns text
language sql stable set search_path = public as $$
  select case when i.text_captured and i.full_text = ''
              then (select c.full_text from everything_item_captures c where c.item_id = i.id)
              else i.full_text end
$$;
create function everything_item_title(i everything_items) returns text
language sql stable set search_path = public as $$
  select case when i.text_captured
              then (select c.title from everything_item_captures c where c.item_id = i.id)
              else i.title end
$$;
revoke all on function everything_item_text(everything_items) from public, anon, authenticated;
revoke all on function everything_item_title(everything_items) from public, anon, authenticated;
grant execute on function everything_item_text(everything_items) to service_role;
grant execute on function everything_item_title(everything_items) to service_role;

-- Whatever is written to a marked item, its title and text end up in the
-- closed table. A reader cannot set the mark: anon has no insert on
-- everything_items, and authenticated may insert only the columns migration
-- 114 granted, which this new column is not among.
create function everything_items_close_capture() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.text_captured then
    -- A marked row is written by a plain insert or an update, never by an
    -- upsert onto a stored address: this trigger blanks the row before the
    -- conflict is seen, so "do update" would get the blanks and the capture
    -- would be lost, and "do nothing" would leave a closed row without an
    -- item. Intake uses a plain insert. Refusing is the safe answer.
    if tg_op = 'INSERT' and exists (select 1 from everything_items x where x.url = new.url) then
      raise exception 'An item for % exists already. A captured item is inserted or updated, never upserted.', new.url using errcode = '23505';
    end if;
    if new.title is not null or coalesce(new.full_text, '') <> '' then
      insert into everything_item_captures as c (item_id, title, full_text)
      values (new.id, new.title, nullif(new.full_text, ''))
      on conflict (item_id) do update
        set title = coalesce(excluded.title, c.title), full_text = coalesce(excluded.full_text, c.full_text), updated_at = now();
    end if;
    new.title := null;
    if new.full_text is not null then new.full_text := ''; end if;
  elsif tg_op = 'UPDATE' and old.text_captured then
    -- The mark was taken off: the item gets its text from our own fetch now.
    delete from everything_item_captures where item_id = new.id;
  end if;
  return new;
end;
$$;
revoke all on function everything_items_close_capture() from public, anon, authenticated;
create trigger everything_items_close_capture before insert or update on everything_items
  for each row execute function everything_items_close_capture();

-- A claim on a marked item keeps no paragraph around its quote. The name
-- sorts after everything_claims_context_paragraph (migration 192), so this
-- runs after that trigger filled the column.
create function everything_claims_no_captured_paragraph() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.context_paragraph is not null
     and (select i.text_captured from everything_items i where i.id = new.item_id) then
    new.context_paragraph := null;
  end if;
  return new;
end;
$$;
revoke all on function everything_claims_no_captured_paragraph() from public, anon, authenticated;
create trigger everything_claims_no_captured_paragraph before insert or update on everything_claims
  for each row execute function everything_claims_no_captured_paragraph();

-- everything_post_for_notewriter of migration 184, with the title and text
-- read through the two functions above.
create or replace function everything_post_for_notewriter(i everything_items) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object(
    'id', i.id, 'url', i.url, 'title', everything_item_title(i), 'source', i.source,
    'creator', (select p.name from everything_projects p where p.id = i.project_id),
    'published_at', i.published_at, 'requested', i.list_requested,
    'text', everything_item_text(i), 'caption_cues', i.caption_cues,
    'asked_passages', asked.passages,
    'only_asked_passages', jsonb_array_length(asked.passages) > 0 and i.checked_scope = 'page' and i.first_checked_at is not null)
    from (select everything_asked_passages(i.id) as passages) asked
$$;

-- everything_post_note of migration 184. The passage is looked for in the
-- item's text wherever it is stored (a capture without text holds no
-- passage), and an outside notewriter is refused a marked item.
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
  if w.outside and i.text_captured then
    raise exception 'Post % holds text a reader sent us, which only our own notewriters read', p_item using errcode = 'PT403';
  end if;
  if w.notes_per_day is not null and (select count(*) from everything_notes n
                                        where n.notewriter_id = w.id and n.created_at > now() - interval '24 hours') >= w.notes_per_day then
    raise exception 'The notewriter % may post % notes in any 24 hours and has posted them', w.id, w.notes_per_day using errcode = 'PT429';
  end if;
  if length(v_passage) < min_passage or length(v_passage) > max_passage then
    raise exception 'A note needs the passage of the post it is about, % to % characters', min_passage, max_passage using errcode = 'PT400';
  end if;
  if position(btrim(regexp_replace(lower(v_passage), '\s+', ' ', 'g')) in regexp_replace(lower(coalesce(everything_item_text(i), '')), '\s+', ' ', 'g')) = 0 then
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

-- everything_reserve of migration 188, plus: an outside notewriter is refused
-- a marked item.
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
  if w.outside and i.text_captured then
    raise exception 'Post % holds text a reader sent us, which only our own notewriters read', p_item using errcode = 'PT403';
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

-- notewriter_api_post of migration 184, plus the same refusal.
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
  if w.outside and i.text_captured then
    raise exception 'This post holds text a reader sent us, which only our own notewriters read' using errcode = 'PT403';
  end if;
  return everything_post_for_notewriter(i);
end;
$$;

notify pgrst, 'reload schema';
