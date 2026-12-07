import axios from "axios";
import { getOAuth1Headers } from "./getOAuthToken";

/** Deletes one of the account's own Community Notes for good
 *  (`DELETE /2/notes/{id}` in X's AI Note Writer API). */
export async function deleteNote(noteId: string): Promise<void> {
  const url = `https://api.x.com/2/notes/${noteId}`;
  await axios.delete(url, { headers: { ...getOAuth1Headers(url, "DELETE") }, timeout: 30000 });
}
