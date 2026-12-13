/* Collects every finished rerun into results.jsonl next to this script: the
 * tweet, the four picks, the answer, the cost and the time. */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "fs";
import * as path from "path";
import { resultEvent } from "../../claude-notes/runner/session";
import { RUNS_ROOT } from "./config";

const read = (dir: string, file: string) => (existsSync(path.join(dir, file)) ? readFileSync(path.join(dir, file), "utf8") : null);

const rows = readdirSync(RUNS_ROOT)
  .map((id) => path.join(RUNS_ROOT, id))
  .filter((dir) => existsSync(path.join(dir, "exit-code")))
  .map((dir) => {
    const id = path.basename(dir);
    const answer = JSON.parse(read(dir, "answer.json") ?? "null");
    const result = resultEvent(dir);
    return {
      id,
      tweet: id.replace(/-c\d+-r\d+$/, ""),
      ...JSON.parse(read(dir, "picks.json")!),
      answer: answer?.kind ?? "none",
      note: answer?.note ?? null,
      reason: answer?.reason ?? answer?.reasoning ?? null,
      cost_usd: result?.total_cost_usd ?? null,
      minutes: Number(read(dir, "duration-ms")) / 60_000,
      exit: read(dir, "exit-code")!.trim(),
    };
  });
writeFileSync(path.join(import.meta.dir, "results.jsonl"), rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
console.log(`${rows.length} runs collected`);
