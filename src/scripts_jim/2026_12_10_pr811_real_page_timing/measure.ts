// Times the instrumented extension builds (build.sh) on real pages that have
// our notes, against the production backend.
//
//   bun run src/scripts_jim/2026_12_10_pr811_real_page_timing/measure.ts [runs]
//
// Every run uses a fresh browser profile. A fresh profile never answers the
// welcome page, so the extension records no reader visits in production.
// One run of one page: wait for the background's first sync, open the page,
// scroll to the bottom like a reader, then sit idle. The run records the
// extension's perf logs (see instrument.ts) and the renderer's total task time
// from the Chrome DevTools Protocol, which includes the host page's own work.
// Results go to results.jsonl next to this file, one line per run.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium, devices, type Page } from "playwright";
import { openPage } from "../../everything-extension/scripts/browser";
import { HIDE_AUTOMATION_FLAG } from "../../pipeline/utils/browserManager";

const BUILDS = "/tmp/claude-1000/s/090438279067/scratchpad/builds";
const VARIANTS = process.env.VARIANTS?.split(",") ?? ["main", "filter", "greg"];
const ALL_PAGES = [
  "https://thezvi.substack.com/p/childhood-and-education-22-voice",
  "https://deepleft.substack.com/p/for-israel-to-survive-zionism-must",
  "https://lironshapira.substack.com/p/anthropics-ai-went-on-a-hacking-rampage",
  "https://www.lesswrong.com/posts/DZPodskqJJNEkMLvH/ai-189-new-math",
];
const PAGES = process.env.PAGES ? ALL_PAGES.filter((url) => process.env.PAGES!.split(",").some((part) => url.includes(part))) : ALL_PAGES;
const BACKGROUND_SYNC_WAIT_MS = 10_000;
const FIRST_RENDER_TIMEOUT_MS = 30_000;
const SCROLL_STEPS = 40;
const SCROLL_STEP_WAIT_MS = 500;
const IDLE_AFTER_SCROLL_MS = 30_000;
const RESULTS = path.join(import.meta.dir, process.env.RESULTS ?? "results.jsonl");

async function taskClock(page: Page) {
  const session = await page.context().newCDPSession(page);
  await session.send("Performance.enable");
  return async () => {
    const { metrics } = await session.send("Performance.getMetrics");
    return metrics.find((m) => m.name === "TaskDuration")!.value;
  };
}

async function measureOnce(variant: string, url: string) {
  const extensionDir = path.join(BUILDS, variant);
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), "cn-pr811-"));
  const context = await chromium.launchPersistentContext(profileDir, {
    channel: "chromium",
    headless: true,
    viewport: { width: 1440, height: 1000 },
    userAgent: devices["Desktop Chrome"].userAgent,
    args: [`--disable-extensions-except=${extensionDir}`, `--load-extension=${extensionDir}`, HIDE_AUTOMATION_FLAG],
  });
  try {
    await new Promise((resolve) => setTimeout(resolve, BACKGROUND_SYNC_WAIT_MS));
    // WARM=1 loads the page once first, so the measured load finds the
    // background's lists already written, as a reader's browser would.
    if (process.env.WARM) {
      const warmup = await openPage(context, url, () => {});
      await warmup.waitForTimeout(BACKGROUND_SYNC_WAIT_MS);
      await warmup.close();
    }
    const logs: string[] = [];
    let firstRender: () => void = () => {};
    const rendered = new Promise<void>((resolve) => { firstRender = resolve; });
    const page = await openPage(context, url, (line) => {
      logs.push(line);
      if (line.includes("perf render")) firstRender();
    });
    await Promise.race([rendered, new Promise((resolve) => setTimeout(resolve, FIRST_RENDER_TIMEOUT_MS))]);
    const renderedAtStart = logs.filter((l) => l.includes("perf render")).length;
    const taskSeconds = await taskClock(page);
    const taskStart = await taskSeconds();
    const scrollHeightBefore = await page.evaluate(() => document.documentElement.scrollHeight);
    await page.mouse.move(720, 500);
    for (let step = 0; step < SCROLL_STEPS; step++) {
      await page.mouse.wheel(0, 1200);
      await page.waitForTimeout(SCROLL_STEP_WAIT_MS);
    }
    await page.waitForTimeout(IDLE_AFTER_SCROLL_MS);
    const taskEnd = await taskSeconds();
    const scrolledTo = await page.evaluate(() => window.scrollY);
    const navigation = await page.evaluate(() => {
      const entry = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
      return { domContentLoaded: Math.round(entry.domContentLoadedEventEnd), load: Math.round(entry.loadEventEnd) };
    });
    const steps = Object.fromEntries(logs.filter((l) => l.includes("perf step")).map((l) => {
      const [label, ms] = l.split("perf step ")[1]!.split(" ");
      return [label, Number(ms)];
    }));
    const renders = logs.filter((l) => l.includes("perf render")).map((l) => l.split("perf render ")[1]!.split(" ").map(Number));
    const lastObserver = logs.filter((l) => l.includes("perf observer")).at(-1)?.split("perf observer ")[1]!.split(" ").map(Number);
    return {
      variant, url, navigation, steps,
      renders: renders.map(([total, anchor, at]) => ({ total, anchor, at })),
      rendersDuringVisit: renders.length - renderedAtStart,
      observerCalls: lastObserver?.[0], observerMs: lastObserver?.[1],
      pageTaskMsDuringVisit: Math.round((taskEnd - taskStart) * 1000),
      scrollHeightBefore, scrolledTo,
      highlightLog: logs.filter((l) => l.includes("→")).slice(0, 2),
    };
  } finally {
    await context.close();
    fs.rmSync(profileDir, { recursive: true, force: true });
  }
}

if (process.env.SMOKE) {
  console.log(JSON.stringify(await measureOnce(process.env.SMOKE, PAGES[0]!), null, 1));
  process.exit(0);
}

const runs = Number(process.argv[2] ?? 3);
for (let run = 0; run < runs; run++) {
  for (const url of PAGES) {
    // Rotating the order keeps a slow minute of the network or the host page
    // from always hitting the same variant.
    const order = VARIANTS.map((_, i) => VARIANTS[(i + run) % VARIANTS.length]!);
    for (const variant of order) {
      try {
        const result = await measureOnce(variant, url);
        fs.appendFileSync(RESULTS, JSON.stringify({ run, ...result }) + "\n");
        console.log(`run ${run} ${variant} ${url}: ${result.renders.length} renders, ${result.rendersDuringVisit} during visit, page task ${result.pageTaskMsDuringVisit} ms`);
      } catch (err) {
        console.log(`run ${run} ${variant} ${url}: FAILED ${err}`);
      }
    }
  }
}
