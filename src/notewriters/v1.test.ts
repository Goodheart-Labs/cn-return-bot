import { expect, mock, test } from "bun:test";

const calls: { fn: string; args: unknown }[] = [];
mock.module("../serviceDb", () => ({
  db: () => ({
    rpc: async (fn: string, args: unknown) => {
      calls.push({ fn, args });
      return { data: { kind: "wait", until: "2027-01-01T00:00:00Z", reason: "queue_empty" }, error: null };
    },
  }),
}));

const { nextPost } = await import("./v1");

test("only a host that asks for the back catalogue calls its function", async () => {
  await nextPost("claude-hq-nathan");
  await nextPost("claude-hq-nathan", true);
  expect(calls).toEqual([
    { fn: "notewriter_next_post", args: { p_notewriter: "claude-hq-nathan" } },
    { fn: "notewriter_next_post_or_back_catalogue", args: { p_notewriter: "claude-hq-nathan" } },
  ]);
});
