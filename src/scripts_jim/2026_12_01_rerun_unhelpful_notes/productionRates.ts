/* The note rate per arm on every WSDM Cup tweet the Claude note writer
 * answered in production, as a control for the rerun: an arm that writes fewer
 * notes on every tweet also writes fewer on the three unhelpful ones. Writes
 * production.jsonl next to this script for analyze.py. */
import { writeFileSync } from "fs";
import * as path from "path";
import { fetchAllRows } from "../../everything-core/paging";
import { db } from "../../serviceDb";

type Row = { id: string; created_at: string; ab_test_picks: Record<string, string> | null; note: string | null; answered_at: string | null };
const rows = await fetchAllRows<Row>(
  () => db()
    .from("pipeline_runs")
    .select("id, created_at, ab_test_picks, note:logs->claude->>note, answered_at:logs->claude->>answeredAt")
    .eq("bot_name", "claude-code")
    .eq("x_account", "wsdm"),
  "id",
  { label: "wsdm claude runs" },
);
const answered = rows.filter((r) => r.answered_at && r.ab_test_picks?.claude_x_model);
writeFileSync(
  path.join(import.meta.dir, "production.jsonl"),
  answered.map((r) => JSON.stringify({ id: r.id, created_at: r.created_at, ...r.ab_test_picks, answer: r.note ? "note" : "no_note" })).join("\n") + "\n",
);
console.log(`${rows.length} WSDM Claude runs, ${answered.length} answered with picks`);
