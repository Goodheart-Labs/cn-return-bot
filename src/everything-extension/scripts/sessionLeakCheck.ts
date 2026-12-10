// Checks that a signed-in session never reaches the pages the extension runs
// on (CN-020, CN-021). It loads a build made against a stand-in backend into
// headless Chromium, signs it in with a made-up session that is about to
// expire, and opens two tabs of a covered site. It fails when
//   - the page hears anything on a BroadcastChannel named like a Supabase
//     auth key, which is how supabase-js tells its other clients of a sign-in;
//   - a request carrying the reader's token, or a token refresh, leaves from
//     the page instead of from the extension's own background.
// It also fails when no query of a content script arrives through the
// background with the reader's token, because then nothing was tested.
//
// What it cannot see: the stand-in page is https and the stand-in backend is
// http on localhost, and Chromium blocks that request from a page. So a build
// whose content scripts query the backend themselves fails here on the
// missing relayed query, not on a request seen leaving the page. It covers
// Chromium only, and it does not sign in, vote or open a realtime channel.
//
//   VITE_SUPABASE_URL=http://127.0.0.1:54999 VITE_SUPABASE_ANON_KEY=anon-key \
//     bunx wxt build            (in src/everything-extension)
//   bun run src/everything-extension/scripts/sessionLeakCheck.ts
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";

const PORT = 54999;
const USER_TOKEN = "reader-access-token";
const REFRESHED_USER_TOKEN = "reader-access-token-refreshed";
const STORED_AUTH_KEY = "sb-127-auth-token";
const CHANNEL_NAMES = ["sb-cn-extension-auth-token", STORED_AUTH_KEY];
const COVERED_VIDEO_ID = "dQw4w9WgXcQ";
const PAGE_URL = `https://www.youtube.com/watch?v=${COVERED_VIDEO_ID}`;
const COVERED_ITEM = { id: "00000000-0000-4000-8000-000000000002", url: PAGE_URL, source: "youtube", title: "stand-in", status: "done", checked_scope: "page", first_checked_at: "2026-01-01T00:00:00Z" };
const SETTLE_MS = 4000;
const SECONDS_TO_EXPIRY = 30;

const user = { id: "00000000-0000-4000-8000-000000000001", aud: "authenticated", role: "authenticated", email: "reader@example.com", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
const session = (accessToken: string, secondsToExpiry: number) => ({
  access_token: accessToken,
  refresh_token: "reader-refresh-token",
  token_type: "bearer",
  expires_in: secondsToExpiry,
  expires_at: Math.floor(Date.now() / 1000) + secondsToExpiry,
  user,
});

interface Seen { method: string; path: string; origin: string; authorization: string }
const seen: Seen[] = [];

const corsHeaders = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
const server = Bun.serve({
  port: PORT,
  hostname: "127.0.0.1",
  fetch(request) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
    seen.push({ method: request.method, path: url.pathname + url.search, origin: request.headers.get("origin") ?? "", authorization: request.headers.get("authorization") ?? "" });
    const body = url.pathname === "/auth/v1/token" || url.pathname === "/auth/v1/signup" ? session(REFRESHED_USER_TOKEN, 3600) : url.pathname === "/rest/v1/everything_items" && !url.search.includes("id=gt.") ? [COVERED_ITEM] : [];
    return Response.json(body, { headers: corsHeaders });
  },
});

const extensionDir = path.resolve(process.argv[2] ?? path.join(import.meta.dir, "../.output/chrome-mv3"));
if (!fs.existsSync(path.join(extensionDir, "manifest.json"))) {
  throw new Error(`no build at ${extensionDir}. Build it first; the command is at the top of this file.`);
}
const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), "cn-leak-check-"));
const context = await chromium.launchPersistentContext(profileDir, {
  channel: "chromium",
  headless: true,
  args: [`--disable-extensions-except=${extensionDir}`, `--load-extension=${extensionDir}`],
});

const failures: string[] = [];
try {
  // The covered site is served from here, so the check needs no network.
  await context.route("https://www.youtube.com/**", (route) => route.fulfill({ contentType: "text/html", body: "<!doctype html><title>stand-in</title><p>stand-in page</p>" }));
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
  await worker.evaluate(([key, value]) => (globalThis as unknown as { chrome: { storage: { local: { set(items: object): Promise<void> } } } }).chrome.storage.local.set({ [key]: value, "cn:welcomeSeen": true }), [STORED_AUTH_KEY, JSON.stringify(session(USER_TOKEN, SECONDS_TO_EXPIRY))] as const);

  const heard: string[] = [];
  await context.exposeBinding("cnHeard", (_source, line: string) => void heard.push(line));
  // The popup is one of the extension's own pages. It may hear the channel;
  // only a web page must not.
  await context.addInitScript((names) => {
    if (!location.protocol.startsWith("http")) return;
    for (const name of names) {
      new BroadcastChannel(name).onmessage = (event) =>
        (window as unknown as { cnHeard(line: string): void }).cnHeard(`on ${location.origin}, ${name}: ${event.data?.event} with session keys [${Object.keys(event.data?.session ?? {}).join(", ")}]`);
    }
  }, CHANNEL_NAMES);

  // Opening the popup makes the background sync the covered pages now, with
  // the session in place, so the content script finds its page covered and
  // asks the backend for the notes.
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${new URL(worker.url()).host}/popup.html`);
  await popup.waitForTimeout(SETTLE_MS);

  const first = await context.newPage();
  await first.goto(PAGE_URL);
  const second = await context.newPage();
  await second.goto(PAGE_URL);
  await second.waitForTimeout(SETTLE_MS);

  // The background's side of what a content script does when a reader acts:
  // a write, a sign-out and the anonymous sign-in a first vote makes. The
  // popup sends the same messages a content script would.
  const ask = (message: object) => popup.evaluate((m) => (globalThis as unknown as { chrome: { runtime: { sendMessage(m: object): Promise<unknown> } } }).chrome.runtime.sendMessage(m), message);
  const vote = await ask({ type: "cn-relay-fetch", url: `http://127.0.0.1:${PORT}/rest/v1/everything_votes`, method: "POST", headers: { apikey: "anon-key", "content-type": "application/json" }, body: "{}" }) as { status?: number };
  if (vote?.status !== 200 || !seen.some((r) => r.method === "POST" && r.path === "/rest/v1/everything_votes" && r.authorization.includes(USER_TOKEN))) {
    failures.push("a relayed write did not reach the backend with the reader's token");
  }
  const refused = await ask({ type: "cn-relay-fetch", url: `http://127.0.0.1:${PORT}/auth/v1/user`, method: "GET", headers: {}, body: null }) as { networkError?: string };
  if (!refused?.networkError) failures.push("the relay sent a request to an auth endpoint, which answers with tokens");
  await ask({ type: "cn-relay-auth", method: "signOut", args: [{ scope: "local" }] });
  const signedOut = await ask({ type: "cn-relay-auth", method: "getSession", args: [] }) as { data?: { session?: unknown } };
  if (signedOut?.data?.session) failures.push("a relayed sign-out left the session in place");
  const anonymous = await ask({ type: "cn-relay-auth", method: "signInAnonymously", args: [] }) as { data?: { session?: { access_token?: string; refresh_token?: string; user?: { id?: string } } } };
  const minted = anonymous?.data?.session;
  if (minted?.user?.id !== user.id) failures.push("a relayed anonymous sign-in returned no user");
  if (minted?.access_token || minted?.refresh_token) failures.push("a relayed sign-in handed tokens to the content script");
  const stored = await worker.evaluate((key) => (globalThis as unknown as { chrome: { storage: { local: { get(k: string): Promise<Record<string, string>> } } } }).chrome.storage.local.get(key), STORED_AUTH_KEY);
  if (!stored[STORED_AUTH_KEY]?.includes(REFRESHED_USER_TOKEN)) failures.push("a relayed sign-in did not save the session in the extension's storage");

  // A page's request to another origin always names the page in its Origin
  // header. The background's names the extension, or nothing on a GET.
  const fromBackground = (request: Seen) => !request.origin.startsWith("http");
  const carriesReader = (request: Seen) => request.authorization.includes(USER_TOKEN) || request.path.startsWith("/auth/v1/");
  for (const line of heard) failures.push(`the page heard the session on a BroadcastChannel (${line})`);
  for (const request of seen.filter((r) => carriesReader(r) && !fromBackground(r))) {
    failures.push(`${request.method} ${request.path} left from ${request.origin || "no origin"} with the reader's credentials`);
  }
  // The covered page is looked up by its address by its content script alone,
  // so this request shows that the relay carried a content script's query.
  if (!seen.some((r) => r.path.includes(COVERED_VIDEO_ID) && r.authorization.includes(USER_TOKEN) && fromBackground(r))) {
    failures.push("no content script's query reached the backend through the background with the reader's token, so the check tested nothing");
  }
  if (process.env.CN_LEAK_CHECK_VERBOSE) for (const r of seen) console.log(`  ${r.method} ${r.path.slice(0, 400)} origin=${r.origin || "-"} auth=${r.authorization.slice(7, 40)}`);
  console.log(`${seen.length} backend requests, ${seen.filter(fromBackground).length} of them from the background; ${heard.length} channel messages reached the page`);
} finally {
  await context.close();
  void server.stop(true);
  fs.rmSync(profileDir, { recursive: true, force: true });
}

if (failures.length > 0) {
  console.error(`FAIL\n${[...new Set(failures)].map((f) => `  - ${f}`).join("\n")}`);
  process.exit(1);
}
console.log("PASS: the session stayed inside the extension");
