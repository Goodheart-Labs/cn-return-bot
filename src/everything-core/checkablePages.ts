import { supabase } from "./supabase";

/** Whether Common Notes can check the page at this address. The rule lives
 *  only in the database, as everything_page_checkable, and the header of
 *  migration 224 explains it. The same rule refuses note requests and items
 *  for other pages, so the extension and the database always agree, and a
 *  change to the rule reaches every installed extension at once. */
export async function fetchPageCheckable(pageUrl: string): Promise<boolean> {
  const { data, error } = await supabase.rpc("everything_page_checkable", { page_url: pageUrl });
  if (error) throw error;
  return data;
}
