-- Checks for migration 227. Run it after the migration. It changes nothing.
-- Every value should be true.
select everything_article_bonus('substack') = 1 and everything_article_bonus(null) = 1 as an_article_gets_1,
       everything_article_bonus('youtube') = 0 as a_video_gets_nothing,
       not exists (select 1 from everything_items i left join everything_projects p on p.id = i.project_id
                    where i.list_open and i.list_rank <> coalesce(p.list_rank, 0) + 0.7 * i.list_readers
                                                         + case when i.source = 'youtube' then 0 else 1 end) as rank_is_creator_plus_readers_plus_bonus;
