/* Reruns the WSDM Cup account's last three notes that X rated not helpful
 * (GOO-900), once per combination of the four claude_x_* A/B tests and
 * repetition. Each run is the production prompt and command of the Claude note
 * writer (jobs/tweet.ts, runner/session.ts). Two things differ. The commands
 * that save the answer are swapped for stub.ts, which writes it into the run
 * folder. And the Claude runs on Jim's own login, not on the notewriter
 * account, so the experiment takes nothing from production.
 *
 * Usage: bun rerun.ts [--reps 2] [--parallel 8] [--limit n]
 * A run whose folder already has an exit code is skipped, so the script can be
 * started again after a crash. */
import { spawn } from "child_process";
import { existsSync, mkdirSync, openSync, writeFileSync } from "fs";
import * as path from "path";
import { parseArgs } from "util";
import { guardedSettingsFile } from "../../claude-notes/imageGuard";
import { tweetPrompt, X_EXAMPLES_PATH } from "../../claude-notes/prompts";
import { tweetHasExamples, tweetModel } from "../../claude-notes/tweetArms";
import { db } from "../../serviceDb";
import { CLAUDE_X_TESTS } from "../../pipeline/ab-testing/abTestsData";
import { RUNS_ROOT } from "./config";

/** The pipeline_runs rows of the three notes, newest first. */
export const TWEET_RUNS = [
  { label: "gta6_browser", runId: "a5b4d968-5ea1-44b4-bc8b-98913ac8f9d1" },
  { label: "katrina", runId: "d95452d8-e8cc-4b68-991f-a9b3c42a59ba" },
  { label: "gta6_pc_port", runId: "a26a4a0d-473e-4b76-80c8-3c82e1a73578" },
];
const RUN_SETTINGS = "/home/jim/dev/repos/devbox/cn-notes-runner/run-settings.json";
const CLAUDE_BIN = path.join(process.env.HOME!, ".local/bin/claude");
const STUB = path.join(import.meta.dir, "stub.ts");
const TIME_LIMIT_MS = 40 * 60_000;

const { values } = parseArgs({ options: { reps: { type: "string", default: "2" }, parallel: { type: "string", default: "8" }, limit: { type: "string" } } });
const reps = Number(values.reps);
const parallel = Number(values.parallel);

function allPicks(): Record<string, string>[] {
  let combos: Record<string, string>[] = [{}];
  for (const test of CLAUDE_X_TESTS) combos = combos.flatMap((c) => test.variants.map((v) => ({ ...c, [test.name]: v.variant.name })));
  return combos;
}

async function loadInput(runId: string) {
  const { data, error } = await db().from("pipeline_runs").select("tweet_id, created_at, input:logs->claude->>input").eq("id", runId).single();
  if (error) throw new Error(JSON.stringify(error));
  if (!data.input) throw new Error(`Run ${runId} has no Claude input`);
  return data as { tweet_id: string; created_at: string; input: string };
}

/** The production prompt, with the answer commands pointing at the stub. Bun
 *  is named by its full path, because the Claude's shell does not find it. */
function experimentPrompt(prompt: string): string {
  const swapped = prompt.replaceAll("bun run claude-notes x-note", `${process.execPath} ${STUB} x-note`).replaceAll("bun run claude-notes x-no-note", `${process.execPath} ${STUB} x-no-note`);
  if (swapped.split(STUB).length !== 3) throw new Error("The prompt did not name both answer commands once each");
  return swapped;
}

type Job = { id: string; runDir: string; prompt: string; picks: Record<string, string> };

function claudeArgs(job: Job): string[] {
  const { model, effort } = tweetModel(job.picks);
  return [
    "-p", job.prompt,
    "--model", model,
    ...(effort ? ["--effort", effort] : []),
    ...(tweetHasExamples(job.picks) ? ["--append-system-prompt-file", X_EXAMPLES_PATH] : []),
    "--exclude-dynamic-system-prompt-sections",
    "--permission-mode", "bypassPermissions",
    "--settings", path.join(job.runDir, "settings.json"),
    "--output-format", "stream-json", "--verbose",
  ];
}

/** Starts Claude with only the basic variables, so an ANTHROPIC_API_KEY from
 *  a .env file can never bill the run to the API. */
function runClaude(job: Job): Promise<void> {
  writeFileSync(path.join(job.runDir, "prompt.md"), job.prompt);
  writeFileSync(path.join(job.runDir, "picks.json"), JSON.stringify(job.picks));
  guardedSettingsFile(job.runDir, RUN_SETTINGS);
  const env = {
    HOME: process.env.HOME!,
    USER: process.env.USER!,
    LANG: process.env.LANG ?? "C.UTF-8",
    PATH: [path.dirname(process.execPath), path.join(process.env.HOME!, ".local/bin"), "/usr/local/bin", "/usr/bin", "/bin"].join(":"),
  };
  const stdout = openSync(path.join(job.runDir, "stream.jsonl"), "w");
  const stderr = openSync(path.join(job.runDir, "stderr.txt"), "w");
  const started = Date.now();
  return new Promise((resolve) => {
    const child = spawn(CLAUDE_BIN, claudeArgs(job), { cwd: job.runDir, env, stdio: ["ignore", stdout, stderr] });
    const timer = setTimeout(() => child.kill("SIGTERM"), TIME_LIMIT_MS);
    child.on("exit", (code, signal) => {
      clearTimeout(timer);
      writeFileSync(path.join(job.runDir, "exit-code"), String(code ?? signal));
      writeFileSync(path.join(job.runDir, "duration-ms"), String(Date.now() - started));
      console.log(`${new Date().toISOString()} ${job.id} ended (${code ?? signal}) after ${Math.round((Date.now() - started) / 1000)}s`);
      resolve();
    });
  });
}

const shuffled = <T>(items: T[]) => items.map((item) => ({ item, key: Math.random() })).sort((a, b) => a.key - b.key).map((x) => x.item);

const jobs: Job[] = [];
for (const tweetRun of TWEET_RUNS) {
  const row = await loadInput(tweetRun.runId);
  allPicks().forEach((picks, combo) => {
    for (let rep = 1; rep <= reps; rep++) {
      const id = `${tweetRun.label}-c${String(combo).padStart(2, "0")}-r${rep}`;
      const runDir = path.join(RUNS_ROOT, id);
      if (existsSync(path.join(runDir, "exit-code"))) continue;
      mkdirSync(runDir, { recursive: true });
      const tweet = { runId: id, tweetId: row.tweet_id, xAccount: "wsdm" as const, createdAt: row.created_at, stage: "claude_waiting", input: row.input, picks };
      jobs.push({ id, runDir, picks, prompt: experimentPrompt(tweetPrompt({ tweet, runDir })) });
    }
  });
}
console.log(`${jobs.length} runs to do, ${parallel} at a time`);
const queue = shuffled(jobs).slice(0, values.limit ? Number(values.limit) : undefined);
await Promise.all(Array.from({ length: parallel }, async () => {
  for (let job = queue.shift(); job; job = queue.shift()) await runClaude(job);
}));
console.log("All runs ended");
