/* Stands in for `bun run claude-notes x-note` and `x-no-note` in the rerun.
 * It checks a note by the same rules as production (xNoteProblems and
 * sourceProblems), but it only writes the answer into the run folder and never
 * touches the database. Like production, it takes only the first answer. */
import { existsSync, readFileSync, writeFileSync } from "fs";
import * as path from "path";
import { sourceProblems, xNoteProblems } from "../../claude-notes/xTweets";
import { RUNS_ROOT } from "./config";

function save(runId: string, answer: Record<string, unknown>) {
  const file = path.join(RUNS_ROOT, runId, "answer.json");
  if (!existsSync(path.dirname(file))) throw new Error(`Run ${runId} does not exist`);
  if (existsSync(file)) throw new Error(`Run ${runId} is not an open run of claude-code`);
  writeFileSync(file, JSON.stringify({ ...answer, savedAt: new Date().toISOString() }, null, 2));
}

const [command, ...args] = process.argv.slice(2);
if (command === "x-note") {
  const note = JSON.parse(readFileSync(args[0]!, "utf8"));
  const text = String(note.note ?? "").trim();
  const problems = [...xNoteProblems(text), ...sourceProblems(text, note.sources)];
  if (problems.length) throw new Error(`The note was not saved. ${problems.join(" ")}`);
  save(note.runId, { kind: "note", note: text, reasoning: note.reasoning, sources: note.sources });
  console.log(`Saved the note on run ${note.runId}. The next X run rates and submits it.`);
} else if (command === "x-no-note") {
  save(args[0]!, { kind: "no_note", reason: args.slice(1).join(" ") });
  console.log(`Recorded that run ${args[0]} needs no note.`);
} else {
  throw new Error(`Unknown command ${command}`);
}
