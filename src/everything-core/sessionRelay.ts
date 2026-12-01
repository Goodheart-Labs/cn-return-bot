import type { SupabaseClient } from "@supabase/supabase-js";
import { extensionStorage } from "./extensionStorage";

/* A content script runs inside someone else's page. Whatever the session
 * touches there, the page can reach: supabase-js announces a sign-in on a
 * BroadcastChannel the page's own scripts can open, and a request made from
 * a content script is the page's request, so it shows up in the page's
 * network log, in a HAR export and in a web archive, tokens included.
 *
 * So a content script holds no session. Its database client is anonymous and
 * hands every request to the extension's background, which adds the reader's
 * token and sends it from the extension's own context. Sign-in, sign-out and
 * "who is signed in" are asked of the background too, and the answers come
 * back with the tokens blanked. The popup and the settings page live on the
 * extension's own origin and keep an ordinary client. */

const EXTENSION_PROTOCOL = /-extension:$/;

/** Whether this code runs as a content script: it has the extension's storage
 *  but lives at a web page's address, not at the extension's own. */
export function isContentScript(): boolean {
  if (!extensionStorage()) return false;
  const protocol = (globalThis as { location?: { protocol?: string } }).location?.protocol ?? "";
  return !EXTENSION_PROTOCOL.test(protocol);
}

export const RELAY_FETCH_MESSAGE = "cn-relay-fetch";
export const RELAY_AUTH_MESSAGE = "cn-relay-auth";

/** The auth calls a content script may ask the background to make. */
export const RELAYED_AUTH_METHODS = ["getSession", "signInAnonymously", "updateUser", "signInWithOtp", "verifyOtp", "signOut"] as const;
type RelayedAuthMethod = (typeof RELAYED_AUTH_METHODS)[number];

/** The part of supabase-js's auth client that shared code may use. The
 *  background, the popup and the website get the real client; a content
 *  script gets the relay below. */
export type SessionAuth = Pick<SupabaseClient["auth"], RelayedAuthMethod | "onAuthStateChange">;

export interface RelayFetchRequest {
  type: typeof RELAY_FETCH_MESSAGE;
  url: string;
  method: string;
  headers: Record<string, string>;
  body: string | null;
}

export type RelayFetchReply =
  | { status: number; statusText: string; headers: Record<string, string>; body: string }
  | { networkError: string };

export interface RelayAuthRequest {
  type: typeof RELAY_AUTH_MESSAGE;
  method: RelayedAuthMethod;
  args: unknown[];
}

function sendToBackground<T>(message: RelayFetchRequest | RelayAuthRequest): Promise<T> {
  const g = globalThis as {
    browser?: { runtime?: { sendMessage(message: unknown): Promise<unknown> } };
    chrome?: { runtime?: { sendMessage(message: unknown): Promise<unknown> } };
  };
  const runtime = g.browser?.runtime ?? g.chrome?.runtime;
  if (!runtime) throw new Error("no extension runtime to relay through");
  return runtime.sendMessage(message) as Promise<T>;
}

/** Statuses whose response may not carry a body, not even an empty one. */
const BODILESS_STATUSES = new Set([204, 205, 304]);

/** A drop-in fetch for the content script's database client. The request is
 *  made by the background, which answers with the plain parts of the
 *  response. It takes what supabase-js passes: an address, and a method,
 *  headers and a text body in `init`. A request that never got an answer
 *  rejects with a TypeError, as fetch does. */
export async function relayFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  if (init?.body != null && typeof init.body !== "string") throw new TypeError("only text bodies can be relayed to the background");
  const headers: Record<string, string> = {};
  new Headers(init?.headers).forEach((value, name) => { headers[name] = value; });
  if (input instanceof Request) throw new TypeError("a Request object cannot be relayed to the background; pass its address and init");
  const request: RelayFetchRequest = { type: RELAY_FETCH_MESSAGE, url: String(input), method: (init?.method ?? "GET").toUpperCase(), headers, body: init?.body ?? null };
  // A background that is gone, as for a content script left over from before
  // an update, makes sendMessage throw.
  const reply = await Promise.resolve().then(() => sendToBackground<RelayFetchReply | undefined>(request)).catch((error: Error) => ({ networkError: error.message }));
  if (!reply || "networkError" in reply) throw new TypeError(reply?.networkError ?? "the background did not answer");
  return new Response(BODILESS_STATUSES.has(reply.status) ? null : reply.body, { status: reply.status, statusText: reply.statusText, headers: reply.headers });
}

/** A content script may reach the database's REST layer and nothing else. The
 *  auth endpoints answer with tokens, so they are never relayed as requests. */
const RELAYED_PATH_PREFIX = "/rest/v1/";
const RELAYED_METHODS = new Set(["GET", "HEAD", "POST", "PATCH", "PUT", "DELETE"]);

/** Whether the relay may send this request: to our own backend's REST layer,
 *  with an ordinary method. */
export function isRelayable(backendUrl: string, url: string, method: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  return parsed.origin === new URL(backendUrl).origin && parsed.pathname.startsWith(RELAYED_PATH_PREFIX) && RELAYED_METHODS.has(method);
}

const TOKEN_FIELDS = new Set(["access_token", "refresh_token", "provider_token", "provider_refresh_token"]);

/** A copy of an auth answer that is safe to hand to a content script: plain
 *  data, with every token blanked. The fields stay, because callers type the
 *  session as supabase-js's `Session`; none of them reads a token. */
export function withoutTokens<T>(answer: T): T {
  return JSON.parse(JSON.stringify(answer, (key, value: unknown) => {
    if (TOKEN_FIELDS.has(key)) return "";
    if (value instanceof Error) return { ...value, name: value.name, message: value.message };
    return value;
  })) as T;
}

/** One relayed auth call. supabase-js answers `{ data, error }` and never
 *  throws, and callers rely on that. So a background that is gone, as for a
 *  content script left over from before an update, or that failed, answers
 *  in the same shape. */
export const relayAuth = (method: RelayedAuthMethod) => async (...args: unknown[]) => {
  const failed = (message: string) => ({ data: { session: null, user: null }, error: { name: "AuthRelayError", message } });
  try {
    return (await sendToBackground({ type: RELAY_AUTH_MESSAGE, method, args })) ?? failed("the extension's background did not answer");
  } catch (error) {
    return failed((error as Error).message);
  }
};

/** The content script's auth client. A change of session reaches a content
 *  script through extension storage, which everything-core/auth.ts watches,
 *  so there is nothing for onAuthStateChange to subscribe to here. */
export const relayedAuth = {
  ...Object.fromEntries(RELAYED_AUTH_METHODS.map((method) => [method, relayAuth(method)])),
  onAuthStateChange: () => ({ data: { subscription: { id: "relay", callback: () => {}, unsubscribe: () => {} } } }),
} as unknown as SessionAuth;

