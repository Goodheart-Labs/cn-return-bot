/* The file in which the scheduler keeps an open job (GOO-917). A job is open
 * from the moment the scheduler takes its work until its kind closes it for
 * good. While it is open, job.json in its run folder holds the work, the
 * attempt, and when its Claude started, or null while it waits for one. A
 * runner that restarts reads these files back, so it picks up every Claude
 * that was at work and every job that was waiting for a Claude, whatever the
 * kind. */

import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "fs";
import * as path from "path";

/** When a job's Claude started, and the plan's weekly usage then. */
export type ClaudeStart = { startedAt: number; weeklyAtStart: number | null };

export type OpenJob = { work: unknown; attempt: number; claude: ClaudeStart | null };

const JOB_FILE = "job.json";

export function saveJob(runDir: string, job: OpenJob) {
  writeFileSync(path.join(runDir, JOB_FILE), JSON.stringify(job));
}

export function forgetJob(runDir: string) {
  rmSync(path.join(runDir, JOB_FILE), { force: true });
}

/** The open jobs among the run folders in `kindDir`. */
export function openJobs(kindDir: string): OpenJob[] {
  if (!existsSync(kindDir)) return [];
  return readdirSync(kindDir)
    .map((name) => path.join(kindDir, name, JOB_FILE))
    .filter(existsSync)
    .map((file) => JSON.parse(readFileSync(file, "utf8")));
}
