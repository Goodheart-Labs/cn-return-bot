/** Runs the x.com site checks once, the same way the nightly run does, and
 *  prints each outcome. Set PROBE_SOCKS to a SOCKS proxy address to send the
 *  browser's traffic through it, and PROBE_CPU to slow the pages down. GOO-1004.
 *
 *    bun run build-ext-dev && bun run src/scripts_jim/2026_12_18_x_check_button/runXChecks.ts
 */
import "dotenv/config";
import { launchWithExtension } from "../../everything-extension/scripts/browser";
import { xChecks } from "../../site-checks/xChecks";

const context = await launchWithExtension(process.env.PROBE_SOCKS ? ({ server: process.env.PROBE_SOCKS } as Parameters<typeof launchWithExtension>[0]) : undefined);
// PROBE_CPU slows every page's main thread down by that factor, as on a
// smaller machine.
const cpuSlowdown = Number(process.env.PROBE_CPU ?? 1);
if (cpuSlowdown > 1) {
  context.on("page", (page) => {
    void context.newCDPSession(page).then((session) => session.send("Emulation.setCPUThrottlingRate", { rate: cpuSlowdown }));
  });
}
try {
  for (const check of xChecks(context)) {
    const started = Date.now();
    const outcome = await check.run().then((saw) => `passed: ${saw}`, (err: Error) => `FAILED: ${err.message}`);
    console.log(`${((Date.now() - started) / 1000).toFixed(1)}s ${check.name}: ${outcome}`);
  }
} finally {
  await context.close();
}
