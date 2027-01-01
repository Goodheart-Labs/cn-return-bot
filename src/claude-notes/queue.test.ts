import { beforeEach, expect, mock, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import * as path from "path";

/* The switch of the back catalogue and which database function a v1 host
 * calls with it. The database client is mocked, so no database runs. */

const EMPTY = { kind: "wait", until: "2027-01-01T00:00:00Z", reason: "queue_empty" };
const OLD_POST = { kind: "post", assignment: "a1", deadline: "2027-01-01T03:00:00Z", item: { id: "old" } };
let calls: string[] = [];
let backCatalogueAnswer: { data: unknown; error: { message: string } | null } = { data: OLD_POST, error: null };
mock.module("../serviceDb", () => ({
  db: () => ({
    rpc: async (fn: string) => {
      calls.push(fn);
      return fn === "notewriter_next_post" ? { data: EMPTY, error: null } : backCatalogueAnswer;
    },
  }),
}));

const { BACK_CATALOGUE_FILE, backCatalogueOn, nextV1Post } = await import("./queue");
const { RUNS_DIR } = await import("./runner/session");

beforeEach(() => {
  calls = [];
  backCatalogueAnswer = { data: OLD_POST, error: null };
});

test("the back catalogue is off until its file exists in the runs folder", () => {
  expect(BACK_CATALOGUE_FILE).toBe(path.join(RUNS_DIR, "back-catalogue"));
  const dir = mkdtempSync(path.join(tmpdir(), "cn-queue-"));
  const file = path.join(dir, "back-catalogue");
  try {
    expect(backCatalogueOn(file)).toBe(false);
    writeFileSync(file, "");
    expect(backCatalogueOn(file)).toBe(true);
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test("a host with the switch off never calls the back catalogue", async () => {
  expect(await nextV1Post(false)).toEqual(EMPTY as never);
  expect(calls).toEqual(["notewriter_next_post"]);
});

test("a host with the switch on asks the one function that puts listed posts first", async () => {
  expect(await nextV1Post(true)).toEqual(OLD_POST as never);
  expect(calls).toEqual(["notewriter_next_post_or_back_catalogue"]);
});

test("a host with the switch on still takes listed posts while the function is missing", async () => {
  backCatalogueAnswer = { data: null, error: { message: "Could not find the function" } };
  const logged = mock(() => {});
  const realError = console.error;
  console.error = logged;
  try {
    expect(await nextV1Post(true)).toEqual(EMPTY as never);
  } finally {
    console.error = realError;
  }
  expect(calls).toEqual(["notewriter_next_post_or_back_catalogue", "notewriter_next_post"]);
  expect(logged).toHaveBeenCalledTimes(1);
});
