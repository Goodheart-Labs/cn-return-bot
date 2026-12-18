/** Opens a reply page of a tweet our X notewriter noted, in headless Chromium
 *  with the built dev extension, and prints every second what each tweet on
 *  the page has: our card, our check button, and its More button. It also
 *  prints the extension's console lines. GOO-1004.
 *
 *    bun run build-ext-dev && bun run src/scripts_jim/2026_12_18_x_check_button/probe.ts [<reply url>]
 */
import "dotenv/config";
import { launchWithExtension } from "../../everything-extension/scripts/browser";
import { withPage } from "../../site-checks/extensionChecks";
import { xChecks } from "../../site-checks/xChecks";

const SECONDS_WATCHED = 40;

const context = await launchWithExtension(process.env.PROBE_SOCKS ? ({ server: process.env.PROBE_SOCKS } as Parameters<typeof launchWithExtension>[0]) : undefined);
try {
  let replyUrl = process.argv[2];
  if (!replyUrl) {
    // The timeline check names the reply page it opened.
    const timelineCheck = xChecks(context)[2]!;
    const saw = await timelineCheck.run();
    console.log("timeline check:", saw);
    replyUrl = saw.match(/on (\S+),/)![1]!;
  }
  await withPage(context, replyUrl, async (page, lines) => {
    for (let second = 0; second < SECONDS_WATCHED; second++) {
      const state = await page.evaluate(() =>
        [...document.querySelectorAll("article")].map((article) => {
          const own = (element: Element) => element.closest("article") === article;
          const buttons = [...article.querySelectorAll("[data-cn-check-tweet]")].filter(own);
          const menus = [...article.querySelectorAll('button[aria-haspopup="menu"]')].filter(own);
          const status = [...article.querySelectorAll("a[href*='/status/']")].map((a) => a.getAttribute("href")).find((href) => /\/status\/\d+$/.test(href!));
          return {
            status,
            card: !!article.querySelector("common-notes-tweet:not([data-empty])"),
            buttons: buttons.length,
            next: buttons[0]?.nextElementSibling?.outerHTML.slice(0, 80) ?? null,
            menus: menus.map((menu) => menu.getAttribute("aria-label")),
          };
        }),
      );
      console.log(second, JSON.stringify(state));
      await page.waitForTimeout(1000);
    }
    console.log("extension log:\n" + lines.join("\n"));
  });
} finally {
  await context.close();
}
