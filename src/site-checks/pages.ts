/** The real pages the site checks open. Each was picked because it should
 *  stay as it is for years: old posts we already checked, with notes, by
 *  creators we follow. A check that fails because one of these pages went
 *  away needs a new page here, not a code fix. */

/** A post with 20 notes on Astral Codex Ten, which runs on its own domain. */
export const CUSTOM_DOMAIN_SUBSTACK_POST = "https://www.astralcodexten.com/p/obscure-pregnancy-interventions-much";
/** The same post as Substack's reader app links it, by its post id. */
export const SUBSTACK_READER_LINK = "https://substack.com/home/post/p-52041324";
/** The front page shows the newest post as one large card, with its picture
 *  and its title side by side. */
export const CUSTOM_DOMAIN_SUBSTACK_HOME = "https://www.astralcodexten.com/";
export const CUSTOM_DOMAIN_SUBSTACK_ARCHIVE = "https://www.astralcodexten.com/archive";
export const CUSTOM_DOMAIN_SUBSTACK = { subdomain: "astralcodexten", feedUrl: "https://astralcodexten.substack.com" };
/** A post on a newsletter's own domain that Common Notes has never read, by
 *  a creator nobody asked us to follow (checked on 2026-11-26). The extension
 *  only runs there because the page is a Substack page. If we ever read one of
 *  The New Critic's posts, its domain gets the extension's script for that
 *  reason, and the check needs another page. */
export const UNCOVERED_CUSTOM_DOMAIN_SUBSTACK_POST = "https://www.thenewcritic.com/p/big-time-college-football";

/** A post with 19 notes on Don't Worry About the Vase, on *.substack.com. */
export const SUBSTACK_POST = "https://thezvi.substack.com/p/childhood-and-education-22-voice";
export const SUBSTACK_ARCHIVE = "https://thezvi.substack.com/archive";
export const SUBSTACK_PUBLICATION = "https://thezvi.substack.com";
export const SUBSTACK_PROFILE_HANDLE = "thezvi";
export const SUBSTACK_PROFILE = `https://substack.com/@${SUBSTACK_PROFILE_HANDLE}`;

/** A video with 36 timestamped notes. It is a collaboration of Chris
 *  Williamson, who uploaded it, and The Fat Electrician, so its owner box
 *  names both channels and links neither. */
export const YOUTUBE_VIDEO = { url: "https://www.youtube.com/watch?v=zB6PhTxnj7U", channelPath: "/@ChrisWillx" };
export const YOUTUBE_CHANNEL = "https://www.youtube.com/@ChrisWillx";
/** A channel page whose first rows list videos we noted. */
export const YOUTUBE_CHANNEL_VIDEOS = "https://www.youtube.com/@veritasium/videos";
/** The first video ever uploaded, and the only video on its channel. Nobody
 *  follows the channel or requests the video, so the video's three-dot menus
 *  always offer our rows. A channel we walk would not do: we check its new
 *  videos within hours, and then a card offers no row. */
export const YOUTUBE_UNFOLLOWED_VIDEO = { url: "https://www.youtube.com/watch?v=jNQXAC9IVRw", channelPath: "/@jawed" };
export const YOUTUBE_UNFOLLOWED_CHANNEL_VIDEOS = "https://www.youtube.com/@jawed/videos";

export const LESSWRONG_POST = { url: "https://www.lesswrong.com/posts/DZPodskqJJNEkMLvH/ai-189-new-math", author: "https://www.lesswrong.com/users/zvi" };
export const LESSWRONG_AUTHOR = "https://www.lesswrong.com/users/zvi";
export const ALIGNMENT_FORUM_POST = {
  url: "https://www.alignmentforum.org/posts/Emp7awtxsYn8MusNq/the-alignment-problem-computer-science-meets-analytic",
  author: "https://www.alignmentforum.org/users/vanessa-kosoy",
};
export const EA_FORUM_POST = {
  url: "https://forum.effectivealtruism.org/posts/JadwtSNrdsSaF6Ciq/intrasolar-and-extrasolar-space-governance",
  author: "https://forum.effectivealtruism.org/users/jordanstone",
};
export const EA_FORUM_POST_WITH_NOTES = "https://forum.effectivealtruism.org/posts/Nhk6fEe7K8EDCkkMN/i-m-clueless-if-our-money-has-made-ai-safer";
export const EA_FORUM_AUTHOR = "https://forum.effectivealtruism.org/users/toby-tremlett";
/** A link post whose notes live on its Substack original,
 *  farmanimalwelfare.substack.com/p/ten-big-wins-in-2026-for-factory, which we
 *  checked with 7 notes (GOO-1030). The extension finds the original through the
 *  line "This is a linkpost for <link>". */
export const EA_FORUM_LINK_POST = "https://forum.effectivealtruism.org/posts/yXKrbrgzQkjvonaSz/ten-big-wins-in-2026-for-factory-farmed-animals";
/** An author whose post list shows a post with notes, "Timelines Alone Don't
 *  Make the Case for Focusing on AI" (checked on 2026-12-03). He posts about
 *  once a month, so the post drops off the list's first page some time in
 *  2027, and the check then needs another author here. */
export const EA_FORUM_AUTHOR_WITH_NOTED_POST = "https://forum.effectivealtruism.org/users/jim-buhler";
/** The EA Forum's two newest posts, asked of its GraphQL API. The forum
 *  stands behind Vercel's bot check. */
export const EA_FORUM_NEWEST_POSTS_QUERY = `https://forum.effectivealtruism.org/graphql?query=${encodeURIComponent('{ posts(input: {terms: {view: "new", limit: 2}}) { results { _id title } } }')}`;
/** An EA Forum page that is not a post. No API gives it, so the fetch ladder
 *  reads it. */
export const EA_FORUM_TOPIC_PAGE = "https://forum.effectivealtruism.org/topics/ai-safety";

/** An ordinary article on a site without an API of its own, for the fetch
 *  ladder and Jina. */
export const PLAIN_ARTICLE = "https://en.wikipedia.org/wiki/Community_Notes";
