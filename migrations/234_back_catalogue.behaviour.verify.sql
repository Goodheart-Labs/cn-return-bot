-- What the back catalogue does, run against the miniature (the commands are
-- at the top of 234_back_catalogue.fixture.sql). The block ends by raising an
-- error that carries every result, so nothing it wrote stays. Each result
-- should be true, and a null counts as a failure.
--
-- Inside one transaction now() never moves, so the checks move the
-- notewriter's last reservation back by hand where time would have passed.
do $$
declare
  r jsonb := '{}';
  x jsonb;
  busy uuid := '00000000-0000-0000-0000-0000000000b1';
  quiet uuid := '00000000-0000-0000-0000-0000000000b2';
  new_post uuid := '00000000-0000-0000-0000-0000000000c1';
  later_new_post uuid := '00000000-0000-0000-0000-0000000000c2';
  old_opened uuid := '00000000-0000-0000-0000-0000000000d1';
  old_busy_creator uuid := '00000000-0000-0000-0000-0000000000d2';
  old_newer uuid := '00000000-0000-0000-0000-0000000000d3';
  old_older uuid := '00000000-0000-0000-0000-0000000000d4';
  old_video uuid := '00000000-0000-0000-0000-0000000000d5';
begin
  -- Nothing of the miniature's own posts is listed or eligible.
  update everything_items set full_text = null;
  insert into everything_notewriters (id, name, owner, every_minutes, lease_minutes) values ('old-bot', 'Old', 'A test', 20, 60);
  insert into everything_projects (id, name, feed_url) values (busy, 'Busy', 'https://busy.example/feed'), (quiet, 'Quiet', 'https://Quiet.example/feed');
  insert into everything_items (id, url, source, full_text, published_at, project_id) values
    (new_post, 'https://quiet.example/p/new', 'substack', 'New text', current_date, quiet),
    (old_opened, 'https://quiet.example/p/opened', 'substack', 'Old text', current_date - 60, quiet),
    (old_busy_creator, 'https://busy.example/p/unopened', 'substack', 'Old text', current_date - 50, busy),
    (old_newer, 'https://quiet.example/p/newer', 'substack', 'Old text', current_date - 30, quiet),
    (old_older, 'https://quiet.example/p/older', 'substack', 'Old text', current_date - 40, quiet),
    (old_video, 'https://www.youtube.com/watch?v=nocaptions', 'youtube', 'Old video', current_date - 20, quiet);
  -- Never offered: checked, no text, a video without captions, flagged, a reader's own text, no creator feed.
  insert into everything_items (url, source, full_text, published_at, project_id, first_checked_at, status) values
    ('https://quiet.example/p/checked', 'substack', 'Old text', current_date - 20, quiet, now() - interval '19 days', 'done');
  insert into everything_items (url, source, full_text, published_at, project_id) values
    ('https://quiet.example/p/unread', 'substack', null, current_date - 20, quiet);
  insert into everything_items (url, source, full_text, published_at, project_id, flagged_at) values
    ('https://quiet.example/p/flagged', 'substack', 'Old text', current_date - 20, quiet, now());
  insert into everything_items (url, source, full_text, published_at, project_id, text_captured) values
    ('https://quiet.example/p/captured', 'substack', 'Old text', current_date - 20, quiet, true);
  insert into everything_items (url, source, full_text, published_at) values
    ('https://nobody.example/p/no-creator', 'substack', 'Old text', current_date - 20);
  insert into everything_link_visits (feed_url, page_url, reader_hash, visited_at) values
    ('https://quiet.example/feed', 'https://quiet.example/p/opened', 'r1', now() - interval '2 days'),
    ('https://quiet.example/feed', 'https://quiet.example/p/opened/comments', 'r2', now() - interval '3 days'),
    ('https://busy.example/feed', 'https://busy.example/p/other', 'r1', now() - interval '2 days'),
    ('https://busy.example/feed', 'https://busy.example/p/other', 'r2', now() - interval '2 days'),
    ('https://busy.example/feed', 'https://busy.example/p/other', 'r3', now() - interval '2 days'),
    -- Too long ago to count: without the 30 days this post would come first.
    ('https://quiet.example/feed', 'https://quiet.example/p/older', 'r1', now() - interval '40 days'),
    ('https://quiet.example/feed', 'https://quiet.example/p/older', 'r2', now() - interval '40 days'),
    ('https://quiet.example/feed', 'https://quiet.example/p/older', 'r3', now() - interval '40 days');

  r := r || jsonb_build_object('old_posts_are_not_listed', (select not bool_or(list_open) from everything_items where id in (old_opened, old_newer)));

  x := notewriter_next_post_or_back_catalogue('old-bot');
  r := r || jsonb_build_object('new_post_first', x -> 'item' ->> 'id' = new_post::text);
  x := notewriter_next_post_or_back_catalogue('old-bot');
  r := r || jsonb_build_object('paced_like_a_feed_post', x ->> 'reason' = 'not_due',
                               'not_due_marks_nothing', (select count(*) = 0 from everything_items where back_catalogue_at is not null));

  update everything_reservations set started_at = started_at - interval '1 hour' where notewriter_id = 'old-bot';
  r := r || jsonb_build_object('plain_call_never_gives_an_old_post', notewriter_next_post('old-bot') ->> 'reason' = 'queue_empty');
  x := notewriter_next_post_or_back_catalogue('old-bot');
  r := r || jsonb_build_object(
    'most_opened_old_post_first', x -> 'item' ->> 'id' = old_opened::text,
    'old_post_is_a_v1_post', x ->> 'kind' = 'post' and x ->> 'reader_request' = 'false' and x -> 'item' ->> 'text' = 'Old text',
    'old_post_is_marked', (select back_catalogue_at is not null from everything_items where id = old_opened),
    'old_post_is_reserved', (select count(*) = 1 from everything_reservations where item_id = old_opened and notewriter_id = 'old-bot' and ended_at is null and not requested),
    'old_post_stays_off_the_list', (select not list_open from everything_items where id = old_opened));

  -- A new post that arrives is taken before the next old one.
  insert into everything_items (id, url, source, full_text, published_at, project_id) values
    (later_new_post, 'https://quiet.example/p/later', 'substack', 'New text', current_date, quiet);
  update everything_reservations set started_at = started_at - interval '1 hour' where notewriter_id = 'old-bot';
  x := notewriter_next_post_or_back_catalogue('old-bot');
  r := r || jsonb_build_object('a_new_post_goes_before_old_ones', x -> 'item' ->> 'id' = later_new_post::text);

  update everything_reservations set started_at = started_at - interval '1 hour' where notewriter_id = 'old-bot';
  x := notewriter_next_post_or_back_catalogue('old-bot');
  r := r || jsonb_build_object('then_the_most_read_creator', x -> 'item' ->> 'id' = old_busy_creator::text);
  update everything_reservations set started_at = started_at - interval '1 hour' where notewriter_id = 'old-bot';
  x := notewriter_next_post_or_back_catalogue('old-bot');
  r := r || jsonb_build_object('then_newer', x -> 'item' ->> 'id' = old_newer::text);
  update everything_reservations set started_at = started_at - interval '1 hour' where notewriter_id = 'old-bot';
  x := notewriter_next_post_or_back_catalogue('old-bot');
  r := r || jsonb_build_object('then_older', x -> 'item' ->> 'id' = old_older::text);

  -- A failed check does not bring the post back, and what is left is not eligible.
  perform notewriter_fail((select id from everything_reservations where item_id = old_opened and ended_at is null), 'The test failed it');
  update everything_reservations set started_at = started_at - interval '1 hour' where notewriter_id = 'old-bot';
  x := notewriter_next_post_or_back_catalogue('old-bot');
  r := r || jsonb_build_object('taken_once_and_only_eligible_posts', x ->> 'reason' = 'queue_empty',
                               'exactly_the_four_marked', (select count(*) = 4 from everything_items where back_catalogue_at is not null));

  -- A post another notewriter of the team holds is neither taken nor marked.
  update everything_items set caption_cues = '[]' where id = old_video;
  insert into everything_reservations (item_id, notewriter_id, place, requested, deadline) values (old_video, 'claude-devbox', 1, false, now() + interval '1 hour');
  update everything_items set list_team_count = 0 where id = old_video;
  x := notewriter_next_post_or_back_catalogue('old-bot');
  r := r || jsonb_build_object('held_post_is_left_alone', x ->> 'reason' = 'queue_empty'
                                 and (select back_catalogue_at is null from everything_items where id = old_video));
  delete from everything_reservations where item_id = old_video;

  -- A video counts once it has its captions.
  update everything_items set caption_cues = '[]' where id = old_video;
  x := notewriter_next_post_or_back_catalogue('old-bot');
  r := r || jsonb_build_object('video_with_captions_is_offered', x -> 'item' ->> 'id' = old_video::text);

  raise exception 'RESULTS %', r;
end;
$$;
