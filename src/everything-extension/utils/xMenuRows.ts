import type { MenuPage, MenuSite } from "./menuRows";
import { menuNamedBy } from "./menuTriggers";
import { tweetAround, type TweetOnPage } from "./tweets";

// The "More" menu of a tweet on x.com. X builds its menus with Base UI, as
// Substack does, so the menu button names its open menu in `aria-controls`.
// A tweet has three buttons that open a menu: More, Repost and Share. More is
// the first one in the tweet, before the tweet's words, and its label is
// translated, so the position is what we read.
const MENU_BUTTON = 'button[aria-haspopup="menu"]';

/** What a check of one tweet asks for. */
export function tweetPage(tweet: TweetOnPage): MenuPage {
  return {
    url: tweet.url,
    title: `@${tweet.handle} on X`,
    noun: "post",
    // The check is of this one tweet, whatever page it is on, so it carries
    // the tweet's own words and not the open page's text.
    current: false,
    // A tweet without words, such as a lone picture, sends none, and the
    // check reads the tweet's page itself.
    text: tweet.text ? `@${tweet.handle} on X:\n${tweet.text}` : undefined,
    checksPerDay: true,
  };
}

/** `hasNote` answers from the list kept on the device. A tweet that has a
 *  note shows its card, and gets no row asking for one. */
export function xMenuSite(hasNote: (tweetId: string) => boolean): MenuSite {
  return {
    name: "x",
    triggerFor(target) {
      const button = target.closest<HTMLElement>(MENU_BUTTON);
      return button && button.closest("article")?.querySelector(MENU_BUTTON) === button ? button : null;
    },
    subjectFor(trigger) {
      const tweet = tweetAround(trigger, location.href);
      if (!tweet || hasNote(tweet.tweetId)) return null;
      return { page: tweetPage(tweet), creator: async () => null };
    },
    menuFor: menuNamedBy,
    mount(group, menu) {
      const native = menu.querySelector('[role="menuitem"]');
      (native?.parentElement ?? menu).prepend(group);
    },
  };
}
