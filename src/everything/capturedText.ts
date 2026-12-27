/** A reader's captured page lives in the closed table everything_item_captures
 *  (migration 230, CN-039). The public row in everything_items is marked
 *  `text_captured` and holds no title and the empty string as its text, so
 *  nobody with the site's public key can read what a reader's device sent.
 *  Server code that needs the title or the text reads the item through here,
 *  with the service key. */

import type { SupabaseClient } from "@supabase/supabase-js";

/** The columns of an item this needs. */
export interface MaybeCaptured {
  id: string;
  title: string | null;
  full_text: string | null;
  text_captured: boolean;
}

/** The item with its captured title and text put back in. An item that is not
 *  marked comes back as it is. A marked item whose text was cleared (null,
 *  not the empty string) stays without text, so the worker fetches the page. */
export async function withCapturedText<T extends MaybeCaptured>(db: Pick<SupabaseClient, "from">, item: T): Promise<T> {
  if (!item.text_captured) return item;
  const { data, error } = await db.from("everything_item_captures").select("title, full_text").eq("item_id", item.id).maybeSingle();
  if (error) throw new Error(`could not read the captured text of item ${item.id}: ${error.message}`);
  const capture = data as { title: string | null; full_text: string | null } | null;
  return { ...item, title: capture?.title ?? null, full_text: item.full_text === "" ? (capture?.full_text ?? null) : item.full_text };
}
