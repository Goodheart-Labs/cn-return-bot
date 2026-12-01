import { fetchWithRetries } from "./retry";
import { isRelayable, RELAY_AUTH_MESSAGE, RELAY_FETCH_MESSAGE, RELAYED_AUTH_METHODS, withoutTokens, type RelayAuthRequest, type RelayFetchReply, type RelayFetchRequest } from "./sessionRelay";
import { supabase, SUPABASE_ANON_KEY, SUPABASE_URL } from "./supabase";

/* The background's side of the session relay (see sessionRelay.ts). */

/** Makes a content script's request with the reader's token in place of
 *  whatever authorization it came with. Without a session it goes out with
 *  the public key, as an anonymous client's would. */
async function answerFetch(request: RelayFetchRequest): Promise<RelayFetchReply> {
  if (!isRelayable(SUPABASE_URL, request.url, request.method)) return { networkError: `refused to relay ${request.method} ${request.url}` };
  try {
    const { data } = await supabase.auth.getSession();
    const headers = new Headers(request.headers);
    headers.set("authorization", `Bearer ${data.session?.access_token ?? SUPABASE_ANON_KEY}`);
    const response = await fetchWithRetries(request.url, { method: request.method, headers, body: request.body ?? undefined });
    const replyHeaders: Record<string, string> = {};
    response.headers.forEach((value, name) => { replyHeaders[name] = value; });
    return { status: response.status, statusText: response.statusText, headers: replyHeaders, body: await response.text() };
  } catch (error) {
    return { networkError: (error as Error).message };
  }
}

async function answerAuth(request: RelayAuthRequest): Promise<unknown> {
  if (!RELAYED_AUTH_METHODS.includes(request.method)) return { data: { session: null, user: null }, error: { message: `auth call ${String(request.method)} is not relayed` } };
  const call = supabase.auth[request.method] as (...args: unknown[]) => Promise<unknown>;
  return withoutTokens(await call.apply(supabase.auth, request.args));
}

/** Answers a relay message from one of the extension's own content scripts,
 *  or returns null for any other message. */
export function answerRelayMessage(message: unknown): Promise<unknown> | null {
  const type = (message as { type?: string } | null)?.type;
  if (type === RELAY_FETCH_MESSAGE) return answerFetch(message as RelayFetchRequest);
  if (type === RELAY_AUTH_MESSAGE) return answerAuth(message as RelayAuthRequest);
  return null;
}
