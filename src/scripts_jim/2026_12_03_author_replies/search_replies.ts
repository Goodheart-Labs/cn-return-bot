/* For every note Nathan posted on X, finds the posts in which the creator the
 * note is about answered it: a reply anywhere in the post's thread, or a quote
 * of the post. It reads posted.json, which posted_notes.sql produces, and asks
 * X's full-archive search with Jim's pay-per-use app. Writes replies.json.
 * On 2026-12-03 the app was out of credits (HTTP 402), so this has never run.
 * crawl_threads.py found the replies instead. This script is kept because it
 * also finds quote posts, which the mirror cannot list.
 *   bun run src/scripts_jim/2026_12_03_author_replies/search_replies.ts */
import { readFile, writeFile } from "node:fs/promises";
import { xGet } from "../2026_10_01_article_traction/x";

const DIR = new URL(".", import.meta.url).pathname;
const POST_FIELDS = "created_at,conversation_id,in_reply_to_user_id,referenced_tweets,public_metrics,note_tweet";
const MAX_IDS_PER_LOOKUP = 100;
const MAX_RESULTS = 100;
/* Full-archive search allows one request per second. */
const SECONDS_BETWEEN_REQUESTS = 1.2;
const RATE_LIMIT_WAITS_SECONDS = [5, 15, 30, 60, 120];
const sleep = (seconds: number) => new Promise((resolve) => setTimeout(resolve, seconds * 1000));

type PostedNote = { tweet_url: string; x_handle: string; slug: string; title: string };

async function search(query: string, startTime: string, label: string) {
  for (const wait of [...RATE_LIMIT_WAITS_SECONDS, null]) {
    await sleep(SECONDS_BETWEEN_REQUESTS);
    const params = { query, start_time: startTime, max_results: MAX_RESULTS, "tweet.fields": POST_FIELDS };
    const result = await xGet("/2/tweets/search/all", params, "app", label);
    if (result.status === 200) return (result.body.data ?? []) as any[];
    if (result.status !== 429 || wait === null) throw new Error(`search failed with ${result.status}`);
    await sleep(wait);
  }
  throw new Error("unreachable");
}

const notes: PostedNote[] = JSON.parse(await readFile(`${DIR}/posted.json`, "utf8"));
const ids = notes.map((note) => note.tweet_url.split("/status/")[1]);
if (ids.length > MAX_IDS_PER_LOOKUP) throw new Error("too many posts for one lookup");
const lookup = await xGet("/2/tweets", { ids: ids.join(","), "tweet.fields": POST_FIELDS }, "app", "nathan_posts");
const nathanPosts = new Map<string, any>((lookup.body.data ?? []).map((post: any) => [post.id, post]));

const results = [];
for (const [index, note] of notes.entries()) {
  const post = nathanPosts.get(ids[index]);
  if (!post) {
    results.push({ ...note, missing: true, answers: [] });
    continue;
  }
  const query = `from:${note.x_handle} (conversation_id:${post.conversation_id} OR url:"${post.id}")`;
  const answers = await search(query, post.created_at, `answers_${post.id}`);
  results.push({
    ...note,
    created_at: post.created_at,
    metrics: post.public_metrics,
    answers: answers.map((answer) => ({
      url: `https://x.com/${note.x_handle}/status/${answer.id}`,
      created_at: answer.created_at,
      kind: answer.referenced_tweets?.some((ref: any) => ref.type === "quoted" && ref.id === post.id) ? "quote" : "reply",
      replies_to_nathan_post: answer.referenced_tweets?.some((ref: any) => ref.type === "replied_to" && ref.id === post.id) ?? false,
      text: answer.note_tweet?.text ?? answer.text,
    })),
  });
}
await writeFile(`${DIR}/replies.json`, JSON.stringify(results, null, 1));
for (const r of results) {
  console.log(`${r.created_at?.slice(0, 10) ?? "missing"} ${r.tweet_url} @${r.x_handle} answers=${r.answers.length}`);
  for (const a of r.answers) console.log(`   ${a.kind}${a.replies_to_nathan_post ? " (direct)" : ""} ${a.url}\n     ${a.text.replace(/\n/g, " ")}`);
}
