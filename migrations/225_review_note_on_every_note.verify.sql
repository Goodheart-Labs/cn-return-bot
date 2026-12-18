-- Checks for migration 225. Run it after the migration, on production or a
-- copy. It uses two notes and one draft it finds there. The block ends by
-- raising an error that carries every result, so nothing it wrote stays. Each
-- result should be true, and a null counts as a failure.
do $$
declare
  r jsonb := '{}';
  nathan uuid := (select u.id from auth.users u join everything_admins a on a.email = lower(u.email) where a.reviewer = 'nathan' and u.email_confirmed_at is not null limit 1);
  reader uuid := (select id from auth.users where everything_reviewer_of(id) is null limit 1);
  plain uuid := (select n.id from everything_notes n where n.claim_id is not null and n.status <> 'hidden' and n.author_id is null
                   and not exists (select 1 from everything_claude_drafts d where d.note_id = n.id) limit 1);
  twin uuid := (select id from everything_notes where x_note_id is not null limit 1);
  draft uuid := (select id from everything_claude_drafts where status = 'posted' and review_note is null limit 1);
  refused boolean;
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', nathan, 'email', (select email from auth.users where id = nathan))::text, true);
  perform everything_claude_set_review_note(plain, ' Too fussy ');
  r := r || jsonb_build_object(
    'plain_note_takes_a_comment', (select review_note = 'Too fussy' and review_note_by = 'nathan' and review_note_at is not null from everything_review_entries(array[plain])),
    'page_shows_it', (select review_note = 'Too fussy' from everything_review_drafts(array[plain])));
  perform everything_claude_set_review_note(plain, 'Good');
  r := r || jsonb_build_object('edit_replaces_it', (select review_note = 'Good' from everything_review_entries(array[plain])),
    'plain_edit_is_logged', exists (select 1 from everything_claude_events where note_id = plain and type = 'review_note' and data ->> 'previous' = 'Too fussy'));
  perform everything_claude_set_review_note(plain, ' ');
  r := r || jsonb_build_object('empty_text_clears_it', (select review_note is null from everything_review_entries(array[plain])));

  perform everything_claude_set_review_note(draft, 'On a draft');
  r := r || jsonb_build_object(
    'draft_keeps_its_own', (select review_note = 'On a draft' from everything_claude_drafts where id = draft),
    'draft_edit_is_logged', exists (select 1 from everything_claude_events where draft_id = draft and type = 'review_note' and data ->> 'text' = 'On a draft'));

  begin
    perform everything_claude_set_review_note(twin, 'x');
    refused := false;
  exception when raise_exception then refused := true;
  end;
  r := r || jsonb_build_object('x_note_is_refused', refused);

  perform set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', reader)::text, true);
  begin
    perform everything_claude_set_review_note(plain, 'x');
    refused := false;
  exception when insufficient_privilege then refused := true;
  end;
  r := r || jsonb_build_object('reader_is_refused', refused,
    'table_closed_to_the_site', not has_table_privilege('anon', 'everything_review_notes', 'select') and not has_table_privilege('authenticated', 'everything_review_notes', 'select'));
  raise exception 'RESULTS %', r;
end;
$$;
