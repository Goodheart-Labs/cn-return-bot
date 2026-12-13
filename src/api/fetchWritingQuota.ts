import axios from "axios";
import { getOAuth1Headers } from "./getOAuthToken";

/** The account's rolling 24-hour writing quota, as X counts it
 *  (`GET /2/notes/quota` in X's AI Note Writer API, announced 2026-12-10).
 *  It counts only public notes, never test notes. A writer that X has not
 *  admitted, or no longer lets write, gets 0 in every number. */
export type WritingQuota = {
  daily_writing_limit: number;
  notes_written_in_past_24_hours: number;
  remaining_quota: number;
  can_write_notes: boolean;
};

const QUOTA_URL = "https://api.x.com/2/notes/quota";

export async function fetchWritingQuota(): Promise<WritingQuota> {
  const response = await axios.get<{ data?: WritingQuota }>(QUOTA_URL, { headers: { ...getOAuth1Headers(QUOTA_URL) }, timeout: 30000 });
  if (!response.data.data) throw new Error(`X answered the quota request without data: ${JSON.stringify(response.data).slice(0, 500)}`);
  return response.data.data;
}
