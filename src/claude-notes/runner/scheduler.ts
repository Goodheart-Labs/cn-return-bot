/* The runner's scheduler (GOO-787): everything that is the same for every
 * kind of job. When it is created, it picks up the jobs that were open when
 * the runner last stopped. On each round it
 *  1. stops every Claude still at work at its time limit,
 *  2. closes every job whose Claude has ended: counts it for the failure
 *     alert, writes its cost row, and lets the job kind close it,
 *  3. while Claudes may start, starts the retries, then fills each kind's free
 *     slots with its waiting work, in the order the kinds are listed.
 *
 * A retry that comes up while Claudes may not start waits for the next round
 * that allows it. Every open job is kept in its run folder (jobFile.ts), so a
 * restarted runner never starts a second Claude on work whose Claude is still
 * at work, and it loses no retry. */

import { mkdirSync } from "fs";
import * as path from "path";
import type { recordClaudeRun } from "../store";
import type { EndedRun, JobKind } from "../jobs/kind";
import { type ClaudeStart, forgetJob, openJobs, saveJob } from "./jobFile";
import type { RunUsage } from "./runUsage";
import type { ClaudeCommand } from "./session";

/** What the scheduler needs from the world, so a test can stand in for it. */
export type SchedulerDeps = {
  kinds: JobKind<any>[];
  sessions: {
    start(session: string, runDir: string, prompt: string, command: ClaudeCommand): void;
    alive(session: string): boolean;
    stop(session: string): void;
    failure(runDir: string): string | null;
    usage(runDir: string): RunUsage;
  };
  /** Each job's run folder is <runsDir>/<kind>/<key>, the same for every try. */
  runsDir: string;
  mayStart(): Promise<boolean>;
  /** The plan's weekly usage now, for the job's log. */
  weekly(): Promise<number | null>;
  recordRun: typeof recordClaudeRun;
  claudeEnded(failure: string | null): Promise<void>;
};

type Job = { kind: JobKind<any>; work: unknown; key: string; runDir: string; attempt: number };

type Running = ClaudeStart & { job: Job; session: string; stopAt: number; timedOut: boolean };

/** tmux needs short session names, and the start of an id is unique enough. */
const SESSION_KEY_CHARS = 20;

export function createScheduler(deps: SchedulerDeps) {
  const running = new Map<string, Running>();
  /** Work two Claudes failed on. It waits for a person or a restart. */
  const gaveUp = new Set<string>();
  /** Jobs waiting for their next Claude: retries, and after a restart the jobs
   *  whose Claude had not started yet. */
  const toStart: Job[] = [];
  const id = (kind: JobKind<any>, key: string) => `${kind.name}/${key}`;

  function jobFor(kind: JobKind<any>, work: unknown, attempt: number): Job {
    const key = kind.key(work);
    const runDir = path.join(deps.runsDir, kind.name, key);
    mkdirSync(runDir, { recursive: true });
    return { kind, work, key, runDir, attempt };
  }

  const sessionName = (job: Job) => job.kind.sessionPrefix + job.key.slice(0, SESSION_KEY_CHARS);

  function track(job: Job, claude: ClaudeStart) {
    running.set(id(job.kind, job.key), { job, ...claude, session: sessionName(job), stopAt: job.kind.stopAt(job.work, claude.startedAt), timedOut: false });
  }

  /** The job file says the job is open before the kind prepares it, so a
   *  runner that dies while the kind takes the work starts it again. Preparing
   *  changes the work's state, for example a tweet's stage, so nothing that
   *  waits or can fail runs between the end of preparing and the file saying
   *  that the Claude started. That is why the weekly usage is read first. */
  async function start(job: Job) {
    saveJob(job.runDir, { work: job.work, attempt: job.attempt, claude: null });
    const weeklyAtStart = await deps.weekly();
    let prepared;
    try {
      prepared = await job.kind.prepare(job.work, job.runDir, job.attempt);
    } catch (err) {
      forgetJob(job.runDir);
      console.error(`Could not start the ${job.kind.name} ${job.key}: ${(err as Error).message}`);
      await deps.claudeEnded(`Could not start the ${job.kind.name} ${job.key}: ${(err as Error).message}`);
      return;
    }
    if (!prepared) {
      forgetJob(job.runDir);
      return;
    }
    const claude = { startedAt: Date.now(), weeklyAtStart };
    saveJob(job.runDir, { work: job.work, attempt: job.attempt, claude });
    track(job, claude);
    deps.sessions.start(sessionName(job), job.runDir, prepared.prompt, prepared.command);
    console.log(`Started ${sessionName(job)} (attempt ${job.attempt})`);
  }

  /** A Claude that ended while the runner was down is closed in the first
   *  round, as any ended one. */
  function pickUpOpenJobs() {
    for (const kind of deps.kinds) {
      for (const { work, attempt, claude } of openJobs(path.join(deps.runsDir, kind.name))) {
        const job = jobFor(kind, work, attempt);
        if (claude) track(job, claude);
        else toStart.push(job);
      }
    }
  }

  function stopIfOverdue(run: Running) {
    if (Date.now() < run.stopAt || !deps.sessions.alive(run.session)) return;
    deps.sessions.stop(run.session);
    run.timedOut = true;
    console.error(`Stopped ${run.session}: still at work ${Math.round((Date.now() - run.startedAt) / 60_000)} minutes after it started, at its time limit`);
  }

  /** The job file goes first. A runner that dies while the kind closes the job
   *  then loses the job instead of closing it twice. */
  async function close(run: Running) {
    const { job } = run;
    running.delete(id(job.kind, job.key));
    forgetJob(job.runDir);
    await deps.claudeEnded(run.timedOut ? `${run.session} was stopped at its time limit` : deps.sessions.failure(job.runDir));
    await deps.recordRun({ tags: job.kind.tags(job.work), startedAt: run.startedAt, runDir: job.runDir, usage: deps.sessions.usage(job.runDir), ref: job.kind.ref(job.work, job.runDir) });
    const ended: EndedRun = { runDir: job.runDir, attempt: job.attempt, startedAt: run.startedAt, weeklyAtStart: run.weeklyAtStart, weeklyAtEnd: await deps.weekly(), timedOut: run.timedOut };
    const outcome = await job.kind.close(job.work, ended);
    if (outcome === "gave_up") gaveUp.add(id(job.kind, job.key));
    if (outcome === "retry") {
      const retry = { ...job, attempt: job.attempt + 1 };
      saveJob(retry.runDir, { work: retry.work, attempt: retry.attempt, claude: null });
      toStart.push(retry);
    }
  }

  async function startWaiting() {
    for (const job of toStart.splice(0)) await start(job);
    for (const kind of deps.kinds) {
      const free = kind.maxRunning - [...running.values()].filter((run) => run.job.kind === kind).length;
      if (free <= 0) continue;
      const fresh = (await kind.waiting(free)).filter((work) => !running.has(id(kind, kind.key(work))) && !gaveUp.has(id(kind, kind.key(work))));
      for (const work of fresh.slice(0, free)) await start(jobFor(kind, work, 1));
    }
  }

  pickUpOpenJobs();
  return {
    async tick() {
      for (const run of running.values()) stopIfOverdue(run);
      for (const run of [...running.values()]) if (!deps.sessions.alive(run.session)) await close(run);
      if (await deps.mayStart()) await startWaiting();
    },
    /** Claudes at work now. */
    running: () => running.size,
  };
}
