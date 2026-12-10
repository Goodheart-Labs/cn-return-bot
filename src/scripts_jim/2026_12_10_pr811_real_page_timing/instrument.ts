// Adds timing logs to src/everything-extension/utils/mountInlineNotes.tsx, in
// place. build.sh runs it on every variant, so all variants carry exactly the
// same instrumentation. It is never committed to the extension itself.
//
// The logs, all at debug level and prefixed "[common-notes] perf":
//   step <label> <ms since the page started loading>  for each step of mountForUrl
//   render <total ms> <anchoring ms> <ms since the page started loading>
//   observer <callbacks so far> <ms spent in them so far>  every 5 seconds
//
// React renders asynchronously by default, so a timer around root.render()
// would miss React's own work. The instrumented build wraps it in flushSync,
// which makes React render before the call returns.
import fs from "node:fs";

const FILE = "src/everything-extension/utils/mountInlineNotes.tsx";
let source = fs.readFileSync(FILE, "utf8");

function replaceOnce(search: string | RegExp, replacement: string) {
  const before = source;
  source = source.replace(search, replacement);
  if (source === before) throw new Error(`instrument: did not find ${search}`);
}

replaceOnce(/^/, `import { flushSync } from "react-dom";
const perfStep = (label: string) => console.debug(\`[common-notes] perf step \${label} \${performance.now().toFixed(1)}\`);
let observerCalls = 0;
let observerMs = 0;
setInterval(() => console.debug(\`[common-notes] perf observer \${observerCalls} \${observerMs.toFixed(2)}\`), 5000);
function timeObserver(callback: MutationCallback): MutationCallback {
  return (mutations, observer) => {
    const start = performance.now();
    callback(mutations, observer);
    observerMs += performance.now() - start;
    observerCalls++;
  };
}
`);
replaceOnce("mountInlineNotes(ctx: ContentScriptContext): Promise<void> {", `$&\n  perfStep("script-start");`);
replaceOnce("const stopBadges = await mountCoverageBadges(ctx);", `$&\n  perfStep("badges");`);
replaceOnce("Promise<() => void> {\n", `Promise<() => void> {\n  perfStep("mount-start");\n`);
replaceOnce("const readerCanonical = await resolveReaderCanonical(href);", `$&\n  perfStep("canonical");`);
replaceOnce("const covered = await getCoveredPageUrls();", `$&\n  perfStep("covered");`);
replaceOnce("item = await fetchItemForUrl(pageUrl);", `$&\n    perfStep("item");`);
replaceOnce("noteSet = await queryClient.fetchQuery(notesQuery);", `$&\n    perfStep("notes");`);
replaceOnce("const closedClaims = await getClosedClaims();", `$&\n  perfStep("settings");`);
replaceOnce("const render = () => {", `$&\n    const renderStart = performance.now();`);
replaceOnce(/const anchored = anchorGroups\(.*\);/, `$&\n    const anchorMs = performance.now() - renderStart;`);
replaceOnce("reactRoot?.render(", "flushSync(() => reactRoot?.render(");
replaceOnce("</QueryClientProvider>,\n    );\n  };", `</QueryClientProvider>,
    ));
    console.debug(\`[common-notes] perf render \${(performance.now() - renderStart).toFixed(2)} \${anchorMs.toFixed(2)} \${performance.now().toFixed(1)}\`);
  };`);
replaceOnce(/const observer = new MutationObserver\((\(.*?\) => \{[\s\S]*?\n  \})\);\n/, "const observer = new MutationObserver(timeObserver($1));\n");

fs.writeFileSync(FILE, source);
