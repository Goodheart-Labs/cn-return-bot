import { afterEach, expect, test } from "bun:test";
import { isContentScript, isRelayable, relayAuth, relayFetch, RELAY_FETCH_MESSAGE, withoutTokens } from "./sessionRelay";

const g = globalThis as Record<string, unknown>;
afterEach(() => {
  delete g.chrome;
  delete g.location;
});

/** Stands in for the extension's runtime and storage, answering every
 *  message with `reply` and keeping what was sent. */
function fakeExtension(protocol: string, reply: unknown) {
  const sent: unknown[] = [];
  g.chrome = { storage: { local: {} }, runtime: { sendMessage: async (message: unknown) => (sent.push(message), reply) } };
  g.location = { protocol };
  return sent;
}

test("only a web page with extension storage is a content script", () => {
  expect(isContentScript()).toBe(false);
  fakeExtension("https:", null);
  expect(isContentScript()).toBe(true);
  for (const protocol of ["chrome-extension:", "moz-extension:", "safari-web-extension:"]) {
    fakeExtension(protocol, null);
    expect(isContentScript()).toBe(false);
  }
});

test("withoutTokens blanks every token and keeps the rest", () => {
  const answer = { data: { session: { access_token: "a", refresh_token: "r", provider_token: "p", expires_at: 5, user: { id: "u", email: "ada@example.com" } } }, error: null };
  const safe = withoutTokens(answer);
  expect(JSON.stringify(safe)).not.toMatch(/"(a|r|p)"/);
  expect(safe.data.session).toEqual({ access_token: "", refresh_token: "", provider_token: "", expires_at: 5, user: { id: "u", email: "ada@example.com" } });
});

test("withoutTokens keeps an error's message", () => {
  const safe = withoutTokens({ error: Object.assign(new Error("Token has expired"), { status: 403 }) });
  expect(safe.error).toMatchObject({ message: "Token has expired", status: 403 });
});

test("relayFetch sends the plain request and rebuilds the response", async () => {
  const sent = fakeExtension("https:", { status: 201, statusText: "Created", headers: { "content-type": "application/json" }, body: '[{"id":1}]' });
  const response = await relayFetch("https://x.supabase.co/rest/v1/t", { method: "post", headers: { apikey: "k" }, body: "{}" });
  expect(sent).toEqual([{ type: RELAY_FETCH_MESSAGE, url: "https://x.supabase.co/rest/v1/t", method: "POST", headers: { apikey: "k" }, body: "{}" }]);
  expect(response.status).toBe(201);
  expect(await response.json()).toEqual([{ id: 1 }]);
});

test("relayFetch rebuilds an empty 204 and rejects like fetch when nothing answered", async () => {
  fakeExtension("https:", { status: 204, statusText: "", headers: {}, body: "" });
  expect((await relayFetch("https://x.supabase.co/rest/v1/t")).status).toBe(204);
  fakeExtension("https:", { networkError: "refused" });
  await expect(relayFetch("https://x.supabase.co/auth/v1/token")).rejects.toThrow(TypeError);
  fakeExtension("https:", undefined);
  await expect(relayFetch("https://x.supabase.co/rest/v1/t")).rejects.toThrow(TypeError);
  g.chrome = { storage: { local: {} }, runtime: { sendMessage: () => { throw new Error("Extension context invalidated."); } } };
  await expect(relayFetch("https://x.supabase.co/rest/v1/t")).rejects.toThrow(TypeError);
  await expect(relayFetch(new Request("https://x.supabase.co/rest/v1/t"))).rejects.toThrow(TypeError);
});

test("the relay sends only REST requests to our own backend", () => {
  const backend = "https://x.supabase.co";
  expect(isRelayable(backend, `${backend}/rest/v1/everything_votes?id=eq.1`, "POST")).toBe(true);
  expect(isRelayable(backend, `${backend}/auth/v1/token?grant_type=refresh_token`, "POST")).toBe(false);
  expect(isRelayable(backend, `${backend}/auth/v1/user`, "GET")).toBe(false);
  expect(isRelayable(backend, `${backend}.evil.example/rest/v1/x`, "GET")).toBe(false);
  expect(isRelayable(backend, "https://evil.example/rest/v1/x", "GET")).toBe(false);
  expect(isRelayable(backend, `${backend}/rest/v1/../../auth/v1/token`, "POST")).toBe(false);
  expect(isRelayable(backend, `${backend}/rest/v1/x`, "CONNECT")).toBe(false);
  expect(isRelayable(backend, "not a url", "GET")).toBe(false);
});

test("a relayed auth call answers in supabase-js's shape when the background is gone or silent", async () => {
  fakeExtension("https:", undefined);
  expect(await relayAuth("getSession")()).toMatchObject({ data: { session: null }, error: { message: expect.any(String) } });
  g.chrome = { storage: { local: {} }, runtime: { sendMessage: () => { throw new Error("Extension context invalidated."); } } };
  expect(await relayAuth("getSession")()).toMatchObject({ data: { session: null }, error: { message: "Extension context invalidated." } });
  fakeExtension("https:", { data: { session: { user: { id: "u" } } }, error: null });
  expect(await relayAuth("getSession")()).toEqual({ data: { session: { user: { id: "u" } } }, error: null });
});
