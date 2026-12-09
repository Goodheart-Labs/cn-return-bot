import "../assets/tailwind.css";
import { browser, defineContentScript } from "#imports";
import { initUiAnalytics } from "../utils/analytics";
import { registerDevReloadHook } from "../utils/devReload";
import { installMenuRows } from "../utils/menuRows";
import { mountTweetCards } from "../utils/mountTweetCards";
import { getNotedTweetIds, onNotedTweetIdsChanged, X_OPENED_MESSAGE_TYPE } from "../utils/notedTweets";
import { listenForRequestInfo } from "../utils/requestInfo";
import { listenForLiveRequests } from "../utils/requestLive";
import { xMenuSite } from "../utils/xMenuRows";

// x.com: a Common Notes card under every tweet we have a note on, and "Check
// this post" in every other tweet's More menu. See "On x.com" in
// docs/extension-behaviour.md. The hosts are also in utils/staticSites.ts.
export default defineContentScript({
  matches: ["*://x.com/*", "*://twitter.com/*", "*://mobile.twitter.com/*", "*://mobile.x.com/*"],
  cssInjectionMode: "ui",
  async main(ctx) {
    initUiAnalytics();
    registerDevReloadHook(ctx);
    // The right-click menu's "Check this page" answers through these two.
    listenForRequestInfo(ctx);
    listenForLiveRequests(ctx);

    let noted = new Set(await getNotedTweetIds());
    const hasNote = (tweetId: string) => noted.has(tweetId);
    installMenuRows(ctx, xMenuSite(hasNote));
    const readPageAgain = await mountTweetCards(ctx, hasNote);
    const stop = onNotedTweetIdsChanged((ids) => {
      noted = new Set(ids);
      readPageAgain();
    });
    ctx.onInvalidated(stop);
    // The catch swallows the "receiving end does not exist" error of a script
    // left behind by an extension reload.
    void browser.runtime.sendMessage({ type: X_OPENED_MESSAGE_TYPE }).catch(() => {});
  },
});
