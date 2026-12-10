/**
 * The input an agent note writer reads for one tweet (GOO-527, GOO-734). The
 * agent bots (src/bots/agentBots.ts) use it. It was built for the Claude Code
 * note writer of X tweets, which now lives in the wsdm-notewriter repository.
 *
 * It is the pipeline's own user message with the replies left out. Videos keep
 * their descriptions and audio transcripts, because the model cannot watch a
 * video. With `describeImages` the images are described in words. Without it
 * the input lists the image links instead.
 *
 * It runs outside any bot config, so the media are described by Gemini, the
 * model the media analysis falls back to.
 */

import type { Post } from "../../api/fetchEligiblePosts";
import { DEFAULT_CONFIG } from "../ab-testing/botConfig";
import { analyzeMediaGemini } from "../media/mediaAnalysisGemini";
import { buildUserMessage } from "../prompts/input/userMessage";
import { getAuthorNoteHistory } from "./authorHistory";

export interface ClaudeTweetInputOptions {
  describeImages: boolean;
  authorHistory: boolean;
  /** The moment the input describes. See buildUserMessage. */
  now?: Date;
}

/** The heading of the list of image links at the end of the input. */
export const IMAGE_LINKS_HEADING = "## Images on the post";

const isPhoto = (media: { type?: string }) => media.type === "photo";

function imageLinks(post: Post): string[] {
  const media = [...(post.media ?? []), ...(post.referenced_tweet_data?.media ?? [])];
  return media.filter(isPhoto).map((m) => m.url).filter((url): url is string => !!url);
}

export async function buildClaudeTweetInput(post: Post, options: ClaudeTweetInputOptions): Promise<string> {
  const keep = (media: { type?: string }[] | undefined) => (options.describeImages ? media : media?.filter((m) => !isPhoto(m)));
  const mediaResult = await analyzeMediaGemini(
    keep(post.media),
    keep(post.referenced_tweet_data?.media),
    DEFAULT_CONFIG.video_description_strategy,
    post.entities,
  );
  const message = buildUserMessage({
    post,
    tweetMedia: mediaResult.tweetMedia,
    quotedTweetMedia: mediaResult.quotedTweetMedia,
    authorNoteHistory: options.authorHistory ? await getAuthorNoteHistory(post.author_id) : undefined,
    now: options.now,
  });
  const links = options.describeImages ? [] : imageLinks(post);
  return links.length ? `${message}\n\n${IMAGE_LINKS_HEADING}\n\n${links.join("\n")}` : message;
}
