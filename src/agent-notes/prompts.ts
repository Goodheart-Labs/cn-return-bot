/* The harness's prompts. The task comes word for word from the Claude note
 * writer's prompts (src/claude-notes/prompts.ts). Only the part on how to work
 * differs, because the harness's model saves notes and starts subagents with
 * function tools instead of Claude Code's shell and Agent tool. Its subagents
 * are the Agents SDK's own, which start from a fresh conversation, so the
 * prompt asks the model to give each one everything it found. `modelName` is
 * how the prompt greets the model. */

import { postTask } from "../claude-notes/prompts";
import { postMarkdown, type AskedPassages } from "../claude-notes/take";
import type { readItem } from "../claude-notes/store";

/** The harness puts the examples into the system prompt. */
const EXAMPLES_AT = "In your system prompt";

export type PostItem = Awaited<ReturnType<typeof readItem>>;

/** What the harness checks: one Common Notes post. The picks are the A/B
 *  picks that decide parts of the prompt. */
export type Job = { item: PostItem; asked: AskedPassages; picks: Record<string, string> };

export function postMessage(job: Job, modelName: string): string {
  return `${postTask({ modelName, examplesAt: EXAMPLES_AT, picks: job.picks, asked: job.asked })}

## How to work here

The post is at the end of this message.

To save a note, call save_draft. A draft with outcome "note" goes up on commonnotes.net at once as an AI note. So call it exactly once per draft. Also save a draft for each passage you researched and decided against, with outcome no_note_needed or too_hard.

Readers see each source's quote under the note, so the quote must appear word for word on the page. So check each quote with find_in_page on its source.

For subagents, use the subagent tool. A subagent starts fresh. It sees the examples in your system prompt, but not this message, the post or the pages you read. So put everything it needs into its task: the passage, what to check, and everything you found that might help it, with the facts, quotes and links. It answers with what it found, and you save the drafts.

If the post has nothing worth checking, call skip_post with the reason.

## The post

${postMarkdown(job.item)}`;
}

/** A subagent's message: the task its parent wrote, with a short frame. */
export const subagentBrief = (task: string) =>
  `Another agent that writes notes gave you this task. The examples in your system prompt show what good and bad notes look like. Do the research the task asks for, and answer with what you found: the facts, the quotes copied word for word from the pages, and their links.

${task}`;
