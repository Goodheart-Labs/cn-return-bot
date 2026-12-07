import { expect, test } from "bun:test";
import { readFileSync } from "fs";
import { join } from "path";
import type { XAccount } from "../api/xAccount";
import { noteProblemsFor } from "./xTweets";

/* The database has its own copy of the rules of an X note (x_note_problems,
 * migration 212), because the X tweet API checks the notes that notewriters
 * outside the runner send. The migration's verify file checks the database
 * against the cases it lists. This test checks those same cases against the
 * TypeScript that the runner's Claudes go through, so a change to one fails
 * until the other agrees. */

const VERIFY_FILE = join(import.meta.dir, "../../migrations/212_x_tweet_api.verify.sql");
const MIN_CASES = 8;

type NoteCase = { account: XAccount; note: string; sources: string; expected: string };

function verifiedCases(): NoteCase[] {
  const sql = readFileSync(VERIFY_FILE, "utf8");
  const block = sql.slice(sql.indexOf("'x_note_cases'"), sql.indexOf(") as cases(acc, note, src, expected)"));
  return [...block.matchAll(/\('(stilt|wsdm)', '([^']*)', '([^']*)', '([^']*)'\)/g)].map((m) => ({
    account: m[1] as XAccount,
    note: m[2]!,
    sources: m[3]!,
    expected: m[4]!,
  }));
}

test("the database's X note rules are checked against the TypeScript rules", () => {
  const cases = verifiedCases();
  expect(cases.length).toBeGreaterThanOrEqual(MIN_CASES);
  for (const c of cases) expect(noteProblemsFor(c.account, c.note, JSON.parse(c.sources)).join(" | ")).toBe(c.expected);
});
