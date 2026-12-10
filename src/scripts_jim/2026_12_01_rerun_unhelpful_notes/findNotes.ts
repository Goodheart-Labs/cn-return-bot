/* Lists the WSDM Cup account's most recent notes rated not helpful, with the
 * pipeline_runs row each came from. */
import { db } from "../../serviceDb";

const { data, error } = await db()
  .from("notes")
  .select("note_id, tweet_id, cn_status, submitted_at, note_text, helpful_count, not_helpful_count")
  .eq("x_account", "wsdm")
  .not("submitted_at", "is", null)
  .order("submitted_at", { ascending: false })
  .limit(500);
if (error) throw new Error(JSON.stringify(error));
const counts: Record<string, number> = {};
for (const n of data) counts[n.cn_status ?? "null"] = (counts[n.cn_status ?? "null"] ?? 0) + 1;
console.log(data.length, counts);
const unhelpful = data.filter((n) => n.cn_status?.includes("NOT_HELPFUL")).slice(0, 5);
for (const n of unhelpful) {
  const { data: runs } = await db().from("pipeline_runs").select("id, bot_name, ab_test_picks, created_at").eq("note_id", n.note_id);
  console.log(JSON.stringify({ ...n, runs }));
}
