/* The Claude note writer's command line (GOO-507). The runner and
 * the Claude agents it starts call it to read the queue, save
 * drafts and answer reviewers. Posts come from the notewriter protocol
 * (src/notewriters/, `bun run notewriter`). Every
 * Common Notes write is logged in everything_claude_events. The two x- commands answer an X tweet (GOO-527)
 * on its pipeline_runs row.
 *
 * Usage: bun run claude-notes <command> [arguments]
 *   draft <draft.json>            saves one draft; a note is posted at once
 *                                 (with CN_DRY_RUN_DIR set: appended to that folder's drafts.jsonl, nothing saved)
 *   posted-since <ISO time>       the notes Claude posted since then, newest first
 *   messages                      reviewer messages still waiting for an answer
 *   answer <answer.json>          { draftId, reply, note?, sources?, reason? }; a note is a proposal the reviewer posts
 *   withdraw <draft id> <reason>
 *   usage                         Claude Code usage of the plan this machine is logged into
 *   examples                      regenerates the examples file from prod
 *   x-note <note.json>            { runId, note, reasoning, sources? }: queues a note on an X tweet for the next X run
 *   x-no-note <run id> <reason>   records that an X tweet needs no note
 *   x-handle <creator slug> <handle | none> <evidence>
 *                                 records a creator's X account, or that they have none
 *   x-missed-examples             rebuilds docs/x-missed-examples.md from prod (needs CN_SUPABASE_READONLY_DB_URL)
 *   judge-examples                rebuilds src/claude-notes/judge-examples.json from the reviews
 *   run                           the runner (src/claude-notes/runner/main.ts) */

import { appendFileSync, readFileSync, writeFileSync } from "fs";
import * as path from "path";
import { JUDGE_EXAMPLES_PATH } from "./judge";
import { addDraft, answerMessage, judgeExamples, type NewDraft, postedSince, propose, unansweredMessages, withdraw } from "./store";
import { readUsage } from "./usage";
import { saveXHandle } from "./xAccounts";
import { declineXTweet, saveXNote } from "./xTweets";


const [command, ...args] = process.argv.slice(2);
// Many commands write to prod, so a flag such as --help must not run one.
// No command takes flags, so any argument that looks like one stops the CLI.
const flag = args.find((a) => a.startsWith("--"));
if (flag) throw new Error(`${command} takes no flags, got ${flag}. See the usage at the top of src/claude-notes/cli.ts`);
function arg(index: number): string {
  const value = args[index];
  if (!value) throw new Error(`${command} needs more arguments. See the usage at the top of src/claude-notes/cli.ts`);
  return value;
}
const readJson = (file: string) => JSON.parse(readFileSync(file, "utf8"));
const print = (value: unknown) => console.log(JSON.stringify(value, null, 2));


async function answer(file: string) {
  const a: { draftId: string; reply: string; note?: string; sources?: NewDraft["sources"]; reason?: string } = readJson(file);
  if (a.note) await propose(a.draftId, { note: a.note, sources: a.sources, reason: a.reason ?? a.reply });
  await answerMessage(a.draftId, a.reply);
  console.log(a.note ? "Answered and proposed a new text" : "Answered");
}

async function main() {
  switch (command) {
    case "draft": {
      // A dry run of the writer (CN_DRY_RUN_DIR set) keeps its drafts in that
      // folder, so a prompt can be tried on real posts without posting a note.
      const dryRunDir = process.env.CN_DRY_RUN_DIR;
      if (!dryRunDir) return print(await addDraft(readJson(arg(0))));
      appendFileSync(path.join(dryRunDir, "drafts.jsonl"), JSON.stringify(readJson(arg(0))) + "\n");
      return console.log(`Dry run: the draft was kept in ${dryRunDir}/drafts.jsonl and not saved or posted.`);
    }
    case "posted-since":
      return print(await postedSince(arg(0)));
    case "run":
      return import("./runner/main");
    case "messages":
      return print(await unansweredMessages());
    case "answer":
      return answer(arg(0));
    case "withdraw":
      return print(await withdraw(arg(0), args.slice(1).join(" ")));
    case "usage":
      return print(await readUsage());
    case "examples":
      return import("./buildExamples");
    case "x-note": {
      const note: { runId: string; note: string; reasoning: string; sources?: NewDraft["sources"] } = readJson(arg(0));
      await saveXNote(note.runId, note);
      return console.log("Saved. The next X run rates the note and submits it if X has room.");
    }
    case "x-no-note":
      await declineXTweet(arg(0), args.slice(1).join(" "));
      return console.log("Recorded that the tweet needs no note.");
    case "x-handle": {
      const handle = arg(1);
      await saveXHandle(arg(0), handle === "none" ? null : handle, args.slice(2).join(" "));
      return console.log(handle === "none" ? "Recorded that the creator has no X account." : `Recorded @${handle.replace(/^@/, "")}.`);
    }
    case "x-missed-examples": {
      const { buildMissedExamples, MISSED_EXAMPLES_PATH } = await import("./missedExamples");
      return console.log(`Wrote ${await buildMissedExamples()} examples to ${MISSED_EXAMPLES_PATH}`);
    }
    case "judge-examples": {
      const examples = await judgeExamples();
      writeFileSync(JUDGE_EXAMPLES_PATH, JSON.stringify(examples, null, 1) + "\n");
      const helpful = examples.filter((e) => e.outcome === "helpful").length;
      return console.log(`Wrote ${examples.length} examples (${helpful} helpful, ${examples.length - helpful} not helpful) to ${JUDGE_EXAMPLES_PATH}`);
    }
    default:
      throw new Error(`Unknown command ${command}. See the usage at the top of src/claude-notes/cli.ts`);
  }
}

await main();
