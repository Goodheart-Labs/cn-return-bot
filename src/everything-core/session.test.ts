import { expect, spyOn, test } from "bun:test";
import type { Session } from "@supabase/supabase-js";
import { fakeBrowser } from "@webext-core/fake-browser";
import { currentSessionState, sessionAuth, subscribeToSession } from "./auth";
import { displayName } from "./session";

const session = (user: { email?: string; user_metadata?: Record<string, unknown> }) => ({ user: { user_metadata: {}, ...user } }) as unknown as Session;

test("displayName skips blank names and emails", () => {
  expect(displayName(session({ email: "", user_metadata: {} }))).toBe("anonymous");
  expect(displayName(session({ email: "" }))).toBe("anonymous");
  expect(displayName(session({ email: "ada@example.com", user_metadata: { user_name: "", full_name: " " } }))).toBe("ada");
  expect(displayName(session({ email: "", user_metadata: { user_name: "", full_name: "Ada Lovelace" } }))).toBe("Ada Lovelace");
  expect(displayName(session({ email: "ada@example.com", user_metadata: { user_name: "ada_x", full_name: "Ada Lovelace" } }))).toBe("ada_x");
});

// The refresh loop of CN-024: a session that is near its expiry the moment it
// is issued, as on a computer with a fast clock.
test("a stored session that is about to expire is shown without being refreshed, so a refresh cannot set off the next one", async () => {
  const stored = { access_token: "a", refresh_token: "r", expires_at: Math.floor(Date.now() / 1000) + 30, user: { id: "u", email: "ada@example.com" } };
  const getSession = spyOn(sessionAuth, "getSession").mockResolvedValue({ data: { session: null }, error: null } as never);
  // The real client would report its own empty session a moment later.
  const onAuthStateChange = spyOn(sessionAuth, "onAuthStateChange").mockReturnValue({ data: { subscription: {} } } as never);
  (globalThis as { browser?: unknown }).browser = fakeBrowser;
  const stop = subscribeToSession(() => {});
  try {
    await fakeBrowser.storage.local.set({ "sb-127-auth-token": JSON.stringify(stored) });
    expect(getSession).toHaveBeenCalledTimes(1); // Only the read at the start.
    expect(currentSessionState().session?.user.id).toBe("u");
    expect(currentSessionState().session?.refresh_token).toBe("");
    await fakeBrowser.storage.local.remove("sb-127-auth-token");
    expect(currentSessionState().session).toBeNull();
  } finally {
    stop();
    delete (globalThis as { browser?: unknown }).browser;
    getSession.mockRestore();
    onAuthStateChange.mockRestore();
  }
});
