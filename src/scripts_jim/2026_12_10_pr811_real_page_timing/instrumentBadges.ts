// Adds step timings to src/everything-extension/utils/coverageBadges.ts, in
// place, in the same "[common-notes] perf step" format as instrument.ts. The
// first measurement showed that the notes wait about two seconds for the
// listing badges to mount, and this finds out which step takes that time.
import fs from "node:fs";

const FILE = "src/everything-extension/utils/coverageBadges.ts";
let source = fs.readFileSync(FILE, "utf8");

function after(search: string, label: string) {
  if (!source.includes(search)) throw new Error(`instrumentBadges: did not find ${search}`);
  source = source.replace(search, `${search}\n  console.debug(\`[common-notes] perf step ${label} \${performance.now().toFixed(1)}\`);`);
}

after("if (!isBadgeSite() || !(await getSettings()).showThumbnailBadges) return null;", "badges-settings");
after("const statusCounts = (await getNotedPageStatusCounts()) ?? {};", "badges-status-counts");
after("if (notedKeys.size === 0 && checkedNoNotesKeys.size === 0) return null;", "badges-checked-urls");
after("  await rebuildCounts();", "badges-display");
after("  const readerResolving = new Set<string>();", "badges-canonicals");
after("\n  scan();", "badges-first-scan");

fs.writeFileSync(FILE, source);
