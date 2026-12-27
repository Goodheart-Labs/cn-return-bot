-- Checks for migration 230. Everything it writes is rolled back at the end.
-- Every value of the last result should be true.
--
-- To test before production, run it against a schema-only copy of production
-- (scripts/schema_fixture.py with every everything_* table, see README_114.md),
-- then this migration, then this file. On production itself it writes and
-- rolls back a project, three items, two notewriters, three reservations,
-- two claims and two notes.
-- The last result must say all_true and every_check_ran.
begin;

create temp table verify_230 (name text primary key, ok boolean not null);
grant all on verify_230 to anon, authenticated, service_role;

insert into everything_projects (id, slug, name) values ('00000000-0000-4000-8000-000000000230', 'verify-230', 'Verify 230');
insert into everything_notewriters (id, name, owner, outside) values ('verify-230-team', 'Team', 'verify', false), ('verify-230-outside', 'Outside', 'verify', true);

-- What intake writes for a captured page, and an ordinary post beside it.
set local role service_role;
insert into everything_items (id, project_id, source, url, title, full_text, text_captured, requested_since, checked_scope)
values ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-000000000230', 'web', 'https://example.com/verify-230-captured',
        'A captured title', 'First paragraph of the page.' || E'\n\n' || 'The captured passage says the bridge opened in 1932, which is the claim.' || E'\n\n' || 'Last paragraph.',
        true, now(), 'page'),
       ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-000000000230', 'web', 'https://example.com/verify-230-fetched',
        'A fetched title', 'A post we fetched ourselves. It says the tunnel opened in 1994, which is the claim.', false, null, 'page');
reset role;
-- The closed row's foreign key is checked at commit; check it here, then put
-- it back, because the item's insert trigger writes the closed row first.
set constraints all immediate;
set constraints all deferred;

-- 1. The public row of a captured item holds no title and no text, and the
--    post list still counts it as read.
set local role anon;
insert into verify_230
select 'anon sees no title and the empty string', coalesce((select title is null and full_text = '' from everything_items where id = '00000000-0000-4000-8000-0000000000a1'), false)
union all select 'an ordinary post keeps its public title and text', coalesce((select title = 'A fetched title' and full_text like 'A post we fetched%' from everything_items where id = '00000000-0000-4000-8000-0000000000b1'), false)
union all select 'the captured item is still listed as read', coalesce((select list_open from everything_items where id = '00000000-0000-4000-8000-0000000000a1'), false);
reset role;

-- 2. Neither public role can read the closed table or the two functions.
do $$
declare v_role text; v_refused boolean;
begin
  foreach v_role in array array['anon', 'authenticated'] loop
    execute format('set local role %I', v_role);
    begin
      perform count(*) from everything_item_captures;
      v_refused := false;
    exception when insufficient_privilege then v_refused := true;
    end;
    insert into verify_230 values (v_role || ' cannot read the closed table', v_refused);
    begin
      perform everything_item_text(i) from everything_items i where i.id = '00000000-0000-4000-8000-0000000000a1';
      v_refused := false;
    exception when insufficient_privilege then v_refused := true;
    end;
    insert into verify_230 values (v_role || ' cannot call everything_item_text', v_refused);
    reset role;
  end loop;
end $$;

-- 3. A reader cannot mark an item as captured.
do $$
declare v_refused boolean;
begin
  set local role authenticated;
  begin
    insert into everything_items (source, url, title, status, text_captured) values ('web', 'https://example.com/verify-230-reader', 'x', 'done', true);
    v_refused := false;
  exception when insufficient_privilege then v_refused := true;
  end;
  reset role;
  insert into verify_230 values ('a reader cannot set text_captured', v_refused);
end $$;

-- 4. The service role reads the capture, and a later write of title and text
--    (what the pipeline does after reading the item) goes to the closed table too.
set local role service_role;
insert into verify_230
select 'the service role reads the captured title and text', c.title = 'A captured title' and c.full_text like '%bridge opened in 1932%'
  from everything_item_captures c where c.item_id = '00000000-0000-4000-8000-0000000000a1';
update everything_items set title = 'A captured title, cleaned', full_text = full_text || '' where id = '00000000-0000-4000-8000-0000000000a1';
update everything_items
   set title = 'A captured title, written back', full_text = 'First paragraph.' || E'\n\n' || 'The captured passage says the bridge opened in 1932, which is the claim.' || E'\n\n' || 'Written back.'
 where id = '00000000-0000-4000-8000-0000000000a1';
insert into verify_230
select 'a text written back stays out of the public row', i.title is null and i.full_text = '' and c.title = 'A captured title, written back' and c.full_text like '%Written back.'
  from everything_items i join everything_item_captures c on c.item_id = i.id where i.id = '00000000-0000-4000-8000-0000000000a1';
reset role;

-- 5. Our own notewriter gets the closed text when it reserves the post; an
--    outside notewriter is refused, on reserving and on reading.
insert into verify_230
select 'our notewriter gets the captured title and text',
       r -> 'post' ->> 'title' = 'A captured title, written back' and r -> 'post' ->> 'text' like '%bridge opened in 1932%' and r ->> 'kind' = 'reserved'
  from (select everything_reserve(w, '00000000-0000-4000-8000-0000000000a1', 5) as r from everything_notewriters w where w.id = 'verify-230-team') x;
do $$
declare v_refused boolean;
begin
  begin
    perform everything_reserve(w, '00000000-0000-4000-8000-0000000000a1', 5) from everything_notewriters w where w.id = 'verify-230-outside';
    v_refused := false;
  exception when sqlstate 'PT403' then v_refused := true;
  end;
  insert into verify_230 values ('an outside notewriter cannot reserve a captured post', v_refused);
  insert into verify_230
  select 'an outside notewriter still reserves an ordinary post', everything_reserve(w, '00000000-0000-4000-8000-0000000000b1', 5) ->> 'kind' = 'reserved'
    from everything_notewriters w where w.id = 'verify-230-outside';
end $$;

-- 6. A note whose passage is in the closed text is accepted, one whose
--    passage is not is refused, and the claim keeps no paragraph.
do $$
declare v jsonb; v_refused boolean;
begin
  v := everything_post_note('verify-230-team', '00000000-0000-4000-8000-0000000000a1', jsonb_build_object(
    'passage', 'The captured passage says the bridge opened in 1932',
    'note', 'The bridge opened in 1937.', 'sources', jsonb_build_array(jsonb_build_object('url', 'https://example.org/bridge', 'quote', 'opened in 1937'))));
  insert into verify_230 values ('a note on a passage of the closed text is posted', v ->> 'kind' = 'posted');
  insert into verify_230
  select 'a claim on a captured item keeps no paragraph', c.context_paragraph is null and c.context_quote like 'The captured passage%'
    from everything_claims c where c.id = (v ->> 'claim')::uuid;
  begin
    perform everything_post_note('verify-230-team', '00000000-0000-4000-8000-0000000000a1', jsonb_build_object(
      'passage', 'These words are nowhere in the captured page at all', 'note', 'y',
      'sources', jsonb_build_array(jsonb_build_object('url', 'https://example.org/x', 'quote', 'x'))));
    v_refused := false;
  exception when sqlstate 'PT400' then v_refused := true;
  end;
  insert into verify_230 values ('a passage that is not in the closed text is refused', v_refused);
  v := everything_post_note('verify-230-outside', '00000000-0000-4000-8000-0000000000b1', jsonb_build_object(
    'passage', 'It says the tunnel opened in 1994',
    'note', 'The tunnel opened in 1995.', 'sources', jsonb_build_array(jsonb_build_object('url', 'https://example.org/tunnel', 'quote', 'opened in 1995'))));
  insert into verify_230
  select 'a claim on an ordinary post still gets its paragraph', c.context_paragraph like '%tunnel opened in 1994%'
    from everything_claims c where c.id = (v ->> 'claim')::uuid;
end $$;
do $$
declare v_refused boolean;
begin
  begin
    perform everything_post_note('verify-230-outside', '00000000-0000-4000-8000-0000000000a1', jsonb_build_object(
      'passage', 'The captured passage says the bridge opened in 1932', 'note', 'y',
      'sources', jsonb_build_array(jsonb_build_object('url', 'https://example.org/x', 'quote', 'x'))));
    v_refused := false;
  exception when sqlstate 'PT403' then v_refused := true;
  end;
  insert into verify_230 values ('an outside notewriter cannot post on a captured item', v_refused);
  -- A capture with a title and no text holds no passage.
  set local role service_role;
  insert into everything_items (id, project_id, source, url, title, full_text, text_captured, checked_scope)
  values ('00000000-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-000000000230', 'web', 'https://example.com/verify-230-empty', 'Only a title', '', true, 'page');
  reset role;
  begin
    perform everything_post_note('verify-230-team', '00000000-0000-4000-8000-0000000000c1', jsonb_build_object(
      'passage', 'Any passage of twenty characters or more', 'note', 'y',
      'sources', jsonb_build_array(jsonb_build_object('url', 'https://example.org/x', 'quote', 'x'))));
    v_refused := false;
  exception when sqlstate 'PT400' then v_refused := true;
  end;
  insert into verify_230 values ('a capture without text accepts no passage', v_refused);
end $$;
-- A captured row cannot be upserted onto a stored address, which would lose
-- the capture or blank the stored row.
do $$
declare v_refused boolean;
begin
  set local role service_role;
  begin
    insert into everything_items (project_id, source, url, title, full_text, text_captured)
    values ('00000000-0000-4000-8000-000000000230', 'web', 'https://example.com/verify-230-fetched', 'A second capture', 'Text of a second capture.', true)
    on conflict (url) do update set title = excluded.title, full_text = excluded.full_text, text_captured = true;
    v_refused := false;
  exception when unique_violation then v_refused := true;
  end;
  reset role;
  insert into verify_230
  select 'a captured row cannot be upserted onto a stored address',
         v_refused and coalesce((select not text_captured and title = 'A fetched title' and full_text like 'A post we fetched%' from everything_items where id = '00000000-0000-4000-8000-0000000000b1'), false)
         and not exists (select 1 from everything_item_captures c where not exists (select 1 from everything_items i where i.id = c.item_id));
end $$;
update everything_claims set context_paragraph = 'put back by hand' where item_id = '00000000-0000-4000-8000-0000000000a1';
insert into verify_230
select 'a paragraph cannot be written onto a captured item''s claim later', bool_and(context_paragraph is null)
  from everything_claims where item_id = '00000000-0000-4000-8000-0000000000a1';

-- 7. Taking the mark off, as intake does when our own fetch replaces the
--    capture, removes the closed copy.
update everything_items set text_captured = false, full_text = null where id = '00000000-0000-4000-8000-0000000000a1';
insert into verify_230
select 'taking the mark off removes the closed copy', not exists (select 1 from everything_item_captures where item_id = '00000000-0000-4000-8000-0000000000a1');

-- 8. The closed table has row level security and no policy.
insert into verify_230
select 'the closed table has row level security and no policy',
       (select relrowsecurity from pg_class where oid = 'everything_item_captures'::regclass)
       and not exists (select 1 from pg_policy where polrelid = 'everything_item_captures'::regclass);

select name, ok from verify_230 order by ok, name;
select bool_and(ok) as all_true, count(*) = 23 as every_check_ran, count(*) as checks from verify_230;

rollback;
