import { expect, test } from "bun:test";
import { readFileSync } from "fs";
import { join } from "path";
import { isCheckablePage } from "./checkablePages";

/* The database refuses note requests and items for pages its own copy of the
 * rule rejects (migration 222, last changed in 223). That migration's verify
 * file checks that copy against a list of example addresses. This test checks
 * the TypeScript rule against the same list, so the two copies cannot drift
 * apart. */

const VERIFY_FILE = join(import.meta.dir, "../../migrations/223_checkable_pages_more_posts.verify.sql");

function verifiedExamples(): [string, boolean][] {
  const sql = readFileSync(VERIFY_FILE, "utf8");
  return [...sql.matchAll(/\('([^']*)', (true|false)\)/g)].map((m) => [m[1]!, m[2] === "true"]);
}

test("the TypeScript rule gives every example in the verify file its expected answer", () => {
  const examples = verifiedExamples();
  expect(examples.length).toBeGreaterThan(50);
  const wrong = examples.filter(([pageUrl, checkable]) => isCheckablePage(pageUrl) !== checkable).map(([pageUrl]) => pageUrl);
  expect(wrong).toEqual([]);
});
