# How the Common Notes extension behaves

This document describes what a reader sees and can do with the Common Notes browser extension (`src/everything-extension/`). It also records the product decisions behind that behaviour, in the last section. If something here looks like a bug or an oversight, check that section first, because several of these choices were made on purpose.

It is a behaviour spec, not a code walkthrough. Each paragraph ends with the file that implements it.

A few words used throughout:

- A **content script** is extension code that the browser runs inside a web page (a standard browser-extension term). Our content scripts find the notes for the page and draw them.
- The **background** is the extension's own long-lived script, a service worker in Chrome's terms. It owns the right-click menus, the periodic sync with our database, and every write that must happen in one place.
- A **covered page** is a page that has a row in `everything_items`, so the pipeline or a reader has put notes on it (a codebase term).
- A creator's **priority window** is the 7 days after someone asks us to check that creator's new posts (a codebase term; the code calls the request a "press"). While it is open, the pipeline checks every new post by that creator.

## Where notes appear

When you open a Substack post or a YouTube video, the extension looks for notes on it. Those two sites are listed in the extension's manifest, so the extension runs there from the moment it is installed. x.com is listed there too, with a script of its own (see the X section). (`entrypoints/notes.content.ts`, `entrypoints/youtube.content.tsx`, `entrypoints/x.content.tsx`, `utils/staticSites.ts`)

Every other site that has notes is picked up while the extension runs. Every 5 minutes, and whenever you open the popup, the background downloads the list of covered pages. For each new hostname on that list, it tells the browser to run our generic content script on that site from now on. It also injects the script straight into tabs that are already open on that site. A tab can then get a second copy of the script while the first still runs, for example when the page you have open is the site's first checked page. The newest copy takes over, and the old one removes everything it drew. So a newly covered site reaches every existing install without a store update, and a tab keeps working while its site becomes covered. (`entrypoints/background.ts` `syncNotedSites`, `entrypoints/generic.content.ts`)

A Substack newsletter on its own domain, such as jasmi.news or astralcodexten.com, gets the generic content script whether it has notes or not. A small detector script runs on every page. It only checks whether the page carries Substack's publication data, and it sends nothing over the network. On a Substack page it asks the background to inject the generic script, which then behaves there as the Substack script does on *.substack.com: menu rows, listing badges, visit recording, and writing a note. Until 2026-11-26 such a newsletter got the script only once one of its pages had notes, so reading the others recorded no visit, and its readers never counted towards its creator. (`entrypoints/substack-domain.content.ts`, `entrypoints/background.ts`)

On a covered page, each claim's passage is found in the page text by fuzzy matching. The extension tries the claim's quote first, then its wider paragraph. When a quote has drifted slightly, it matches only the first and last 6 words. (`utils/anchorGroups.ts`, `utils/anchor.ts`)

A note whose passage the author has since changed is not shown in the extension, and the popup does not count it. A Claude judges every passage that left its post, and when the change makes the note no longer relevant, it stores what the post says there now (`everything_claims.updated_quote`). When the passage was only reworded, its claim takes the new wording, and the extension shows the note on it as before. The page no longer says what the note answers, and the fuzzy matching would otherwise pin the old note on the corrected sentence. The note stays on the website, where its card says what the post reads now, and it is listed on commonnotes.net/corrections. Until GOO-911 (2026-12-03) the extension anchored such a note to the new wording. (`fetchPageNotes` in `utils/claimGroups.ts`)

Substack's own reader links, such as `substack.com/home/post/p-<id>`, `substack.com/inbox/post/<id>` and `substack.com/@author/p-<id>`, do not contain the publication's post address. The background resolves them with a fetch that carries no cookies, which Substack answers with a redirect to the real post. The background keeps each answer, so a post is resolved once, whichever part of the extension asks. This is why notes and listing badges also work in the Substack home feed, in the inbox and on profile pages. (`utils/readerCanonical.ts`, `src/everything-core/substack.ts`)

When a read from our database fails on the network or with a server error, the extension tries again after about 1, 2 and 4 seconds. If the database still cannot be reached, the page shows no notes. It never pretends that a page is unchecked during an outage. Writing your own note from the right-click menu still works on such a page: posting looks the page up again, and once the note is posted the page shows its notes. (`utils/mountInlineNotes.tsx`, `@cn/core/retry.ts`)

The notes follow the page's light or dark theme, so a dark Substack gets dark notes. (`utils/pageTheme.ts`)

## How notes show on an article page

### Display choices per status

Every note has one of three statuses: rated helpful, needs more ratings, or rated not helpful. For each status you choose how its notes show:

- **Open**: the note's card is on screen without a click.
- **Collapsed**: a marker beside the passage and a tint over the passage. A click on either opens the card.
- **Dot only**: the marker alone, with no tint. Only a click on the marker opens the card.
- **Hidden**: nothing on the page.

By default, helpful notes are open, notes that need ratings are collapsed, and not-helpful notes are dot only. One claim can hold several notes. It shows in the most prominent choice among its notes, so a claim with one open note is open. (`utils/settings.ts` `DEFAULT_NOTE_DISPLAY`, `utils/claimGroups.ts`, `components/NoteDisplayChoices.tsx`)

### Overlapping quotes and pointing at a claim

Two claims can quote overlapping words, for example one sentence and the whole paragraph around it. Each claim's words are tinted in their own see-through layer, so words covered by two claims look darker than words covered by one. Darkness stops growing after three overlapping claims, so the text stays readable. (`utils/passageHighlights.ts`, `assignLayers` in `utils/overlaps.ts`)

When you point at a claim's marker with the mouse, reach it with the Tab key, point at its open card, or point at its tinted words, exactly that claim's words get a stronger tint. Over overlapping tints, the pointer picks the shortest quote, the same one a click would open. The card you opened last keeps its words strongly tinted while it is open. This shows which words a marker is about, even where several quotes overlap, and for a claim set to dot only, whose words otherwise have no tint.

A click on tinted words opens the claim whose quote is shortest among those covering the clicked spot, because it is the most specific. The other claims there stay reachable through their own markers. A second click on the same spot closes the card again. (`components/InlineNotes.tsx`, `mostSpecific` in `utils/overlaps.ts`)

### Marker colours

Each marker takes the colour of the best status among the notes on its passage. Green means helpful, blue means it needs more ratings, and red means not helpful. These are the same colours as the status dot on the note card. (`utils/claimGroups.ts`, `utils/markerPalette.ts`)

### Margin cards and the 200 px rule

By default, markers sit in the right margin beside the text, and a card opens in the margin next to its marker. This is the **margin style**. It follows the same rules as a minisite's margin (`flowMarginColumn`). Every claim has a **home**: the place its dot takes when every claim is a dot, level with its words or stacked just below the dot above it. By default every dot stays at its home. The card you open sits exactly at its home. A card above it that reaches into that place turns into a dot and stays one after you close yours, until you click it or reload the page. A card below an open card moves down below it. A card that opens by itself only does so if it lands at most 200 px below its home. Further down it would sit beside unrelated text, so its claim keeps just its dot until you click it. An open card covers the dot column, unless that would hide another claim's dot. Then it sits just right of the dots, so every dot stays visible. Clicking a dot that shows beside its open card closes the card, whoever opened it. Two advanced settings change this: "Move the dots below an open note down below it" makes dots move down below an open card as well, and "Where an open note sits" picks over the dots, beside them, or the default. Minisites always use the defaults. The column is computed again from the positions on screen whenever the page changes, so a page whose text loads bit by bit, such as Substack, simply gains entries as it loads. (`src/everything-core/marginCards.ts`, `components/InlineNotes.tsx`)

When the window is too narrow for a 300 px card, or the page clips its margin, the extension falls back to the **classic style**: a badge at the end of the passage and a popover over the text. You can also pick the classic style in the settings. In the classic style an "open" note behaves like a collapsed one. (`components/InlineNotes.tsx`)

### Opening and closing cards

Every card has a close button. A card that opened by itself closes only through that button. Cards you open yourself behave differently: you see one at a time, and a click elsewhere on the page or opening another card closes it. (`utils/cardChoices.ts`)

When you close a card with its close button, it stays closed on later visits until you open it again. The list of closed claims is kept on your device. (`utils/closedNotes.ts`)

For screen readers, a card you opened is a dialog, and a card that opened by itself is a side note. Both are named after the start of their quote. (`components/InlineNotes.tsx`)

### The top bar

Every card starts with a top bar. On the left is a counter such as "2 of 3 on this page" ("in this video" on YouTube). Clicking it opens the page's next claim, in reading order, and wraps around at the end. On the right is the close button. On a page with only one claim the counter is left out. (`NextNoteButton` in `components/ClaimNoteStack.tsx`)

Under the note's text, a quiet line gives its status on the left ("Needs more ratings from readers", "Currently rated helpful" or "Currently rated not helpful") and who wrote it on the right. The rating question follows directly. The status used to sit above the text in bold, where readers took it for a heading. Hovering a rating pill says what that answer is for: Yes is accurate and matters here, Somewhat is accurate but a small point, No is wrong, misleading or not worth a note. (`NoteBox.tsx`, `VoteRatings.tsx` in `src/everything-features/notes/`)

Notes refresh in place. A vote, a new note or a deletion anywhere on the page updates the markers at once. (`utils/mountInlineNotes.tsx`)

## YouTube

On a covered video, small pins on the scrub bar mark each claim, coloured by status. Claims set to open or collapsed pop up on their own: their card appears over the video while playback is inside the claim's part of the video, and fades out a little after playback leaves that part, unless you are interacting with it. A claim set to dot only, which is the default for not-helpful notes, gets only its pin.

A click on a pin opens that claim's card without moving the video. A second click on the same pin closes it. The "2 of 3 in this video" counter and the popup's jump link open the next claim's card the same way. A card you opened like this stays up wherever playback goes, until you close it, click elsewhere on the page or open another one. While playback is outside the claim's part, the card's top bar shows the claim's start time as a button, such as "▶ 12:34", which moves the video there. A double click on a pin does the same at once. Once playback is inside the claim's part, the card behaves like one that popped up by itself. When two claims' parts overlap, the one you asked for wins. (`components/YoutubeOverlay.tsx`, `components/ScrubberPins.tsx`)

You can write your own note on a stretch of a video you are watching. The three-dot menu under the playing video has a row such as "Write a note at 12:34", named after the time the video is at. On a watch page, the right-click menu's "Write a note on this video" opens the same editor at the current time, and so does "Write a Common Note on this" over a selection, whatever text is selected. Opening the editor pauses the video, and closing it, by posting or cancelling, plays the video on if it was playing. The editor shows the stretch the note is about, from 10 seconds before that time up to it, because people react after they hear the sentence. Buttons move either end by 5 seconds, and a stretch is at most 2 minutes long. The note is tied to that stretch only, never to caption lines. Once posted it gets a pin and a card during playback like any other note, by the same display choices, and the website shows it as a clip of that stretch. The editor sends nothing to our server until you post, and a video nobody checked yet gets its item only then. Shorts and live streams have no editor. (`utils/videoNoteWriter.tsx`, `components/VideoNoteOverlay.tsx`, `utils/videoNoteRange.ts`, `postClaimWithNote` in `src/everything-core/postNote.ts`)

The card can be dragged and resized like a desktop window, and the next card on the same video opens where you left the last one. Dismissing a card hides it only while playback stays in that claim's part. If you seek back into it, the card shows again. YouTube does not use the remembered closed-card list. (`components/YoutubeOverlay.tsx`, `components/FloatingWindow.tsx`)

## X (x.com)

On x.com the extension draws a Common Notes card under every tweet we have a note on, in a timeline and on the tweet's own page. Two kinds of note show there, through the same card: a note our X notewriter submitted to X, whatever became of it there, and a Common Notes note an AI wrote on a tweet a reader asked us to check. A note a person wrote on a tweet's page never shows there, because the card says "Written by AI" (migration 220). X shows a submitted note only once its own raters found it helpful, which is about 1 in 20 of ours, so for most of these notes the card is the only place anyone sees them. (`entrypoints/x.content.tsx`, `utils/mountTweetCards.tsx`, `components/TweetNotes.tsx`, migration 214)

The card carries our name, the note with its links, the status our own readers' votes give it, "Written by AI" and the three rating pills. A vote is an ordinary Common Notes vote: on an X note it goes to the note's twin (migration 164) and pledges no donation, on a Common Notes note it pledges one as anywhere else. The card says nothing about what became of a note on X. A collapsed card is one line with our name and "Show note". An open card has a small arrow in its corner, "Hide note", that collapses it again. A card counts as seen and as opened like any other note, with the surface `x`.

Which notes show, and how, has its own settings, "Notes on X", apart from the display choices for other sites (Jim, 2026-12-10). A note we sent to X is shown by what X itself does with it. A note X already shows is hidden by default, so we never draw a second copy of what X put on the page. A note that still needs ratings on X starts open, and a note X's raters rated not helpful starts collapsed. Each of the three can be set to open, collapsed or hidden. A Common Notes note on a tweet follows the general display choices by our readers' votes, so a helpful one is open, because X never shows it. Its "dot only" choice shows the collapsed line, because a tweet has no passage to put a dot on.

X draws a tweet anew whenever its counts change, which on a busy tweet is every few seconds, and the new drawing has none of our card. The card belongs to the tweet, not to the element X drew, and it moves into the tweet's newest element before the browser paints. Until 2026-12-10 a fresh card was built each time, which made it blink.

The card must not pass for something X drew. It uses our colours and type, says "Common Notes", and never says "Community Notes" (see `PRODUCT.md`, Brand Commitments).

A tweet without a note gets the row "Check this post" in its own More menu (see Three-dot menus).

It also gets a small button with our note marker in its header, just left of X's More button, that asks for the same check with one press. The row alone was hard to find: in the first 40 hours of 0.7.0, 3 of 411 devices pressed it, while the tweets they asked about drew nearly every view the cards on x.com had. The button is grey like X's own header icons, with a grey tint under the pointer, and its tooltip says "Check this post with Common Notes". It is left off a tweet that has a note, a tweet we read and found nothing on, and a tweet you already asked about. It counts against the same 5 checks a day as the row. X draws a tweet anew every few seconds, so a button X dropped is put back when the page is next read. (`utils/tweetCheckButtons.ts`, `utils/mountTweetCheckButtons.ts`)

X renames its classes and test ids often, so the extension reads none of them. A tweet is an `<article>`, and it names itself through the link to its own page, `/<handle>/status/<id>`. `utils/tweets.test.ts` runs this against tweets saved from x.com; when X changes its markup, save the pages again and make that test pass. (`utils/tweets.ts`)

## Listing badges

On a listing, such as a Substack front page, a YouTube channel's videos tab or the LessWrong front page, every card that links to a covered page gets a small circle in the upper-right corner of its picture. If there is no picture, the circle goes in the card's corner. The circle shows the number of notes that you have not set to hidden. A page we read in full and found nothing to note on gets the same circle with a check mark. The counts come from the list the background synced, so drawing badges sends nothing to our server. You can turn badges off in the settings. (`utils/coverageBadges.ts`)

Badges appear only on Substack, including newsletters on their own domain such as Astral Codex Ten, on YouTube, on LessWrong, on the Alignment Forum and on the EA Forum. The extension also runs on any other site where one page was checked, for example on every Claude chat because someone once checked claude.ai/new. Those sites get no badges. Their pages are chats and articles, not the listings the badge rules were built for, and a bullet in a Claude answer that cited a checked page got a circle on top of its text (GOO-742).

On YouTube the circle sits in the upper-left corner of the thumbnail instead. When you hover a thumbnail, YouTube shows its "Watch later" and "Add to queue" buttons in the upper-right corner, on top of anything we put there. The same goes for the grid of suggested videos the player shows when a video ends, the end screen: each tile that leads to a covered video gets the circle in its thumbnail's upper-left corner. Until GOO-773 the circle sat on top of the tile's view count there, and only the first such tile got one.

On the EA Forum the circle sits just left of the card's controls, centred on them: left of the comment count in a post row and in the card view, left of the menu button in a row without comments, and left of the link icon on a comment. The upper-right corner of an EA Forum card holds its menu button, and the circle used to cover it (GOO-908).

A card gets one circle, however many of its links lead to the post. A post title in large type is never a card of its own: on Astral Codex Ten's front page the newest post's title got a second circle on top of its words until GOO-908. The daily site checks fail when a listing they open shows two circles for one post in one card, or a circle on top of text or a button.

The circle grows a little under the mouse. A click on it does not open the post. It opens a small card under the circle with the popup's own sentence for that page: "We checked this post and found nothing to note" or "3 Common Notes on this page". The card names no author, because the synced list does not know authors. The card closes in two ways only: a second click on the circle, or the mouse leaving the circle. Scrolling closes it too, because it moves the circle out from under the mouse. On a touch screen there is no mouse, so a tap elsewhere on the page closes it, because the browser then reports that the pointer left the circle. (`components/BadgeCard.tsx`, `utils/mountBadgeCard.tsx`)

Links in written text get no circle, because they are part of what someone wrote, not an entry in a listing. That covers links inside an article, a comment or a Substack note: a link surrounded by much more text, a link that shows its own web address, and a link nested inside another link, such as a link inside an embedded note. A preview box that is a link by itself, such as the quote a Substack note shares from a post, gets the circle in its own corner. Square pictures count as profile pictures or publication icons, never as a post's cover. A link that is mostly a square icon, such as a publication's tile in Substack's subscription sidebar, gets no circle, even when it leads to a post we checked. Before, a note's circle went to the note's largest picture, which could be an unrelated screenshot.

## The popup

The popup is the window that opens from the extension's toolbar button. It starts with one sentence about the current page. Examples: "2 Common Notes on this page, 1 needs more ratings", "We checked this page and found nothing to note", or "We haven't checked this page yet". The counts include every note, whatever your display choices. While at least one note is not hidden, the sentence is a link that jumps to the next note. (`entrypoints/popup/App.tsx`, `utils/pageStatus.ts`)

Below the sentence, the popup can show two buttons.

- **The request button**, "Check this page", asks us to check this page. It shows only on content pages that we have not read in full. On YouTube, X, Substack and the forums (LessWrong, the Alignment Forum, the EA Forum) it shows only on a video or a post, never on a front page, feed, channel page, inbox or profile. A Substack note, such as `substack.com/@author/note/c-<id>`, counts as a post (since 2026-12-14; before, the popup offered the request on substack.com only for addresses with /p/). So do a long-form X Article, the posts of LessWrong's book collections (/rationality/, /codex/ and /hpmor/) and a Google Doc (since 2026-12-14, migration 223). It never shows on commonnotes.net, on local addresses such as localhost, in ChatGPT or Claude chats (a published Claude artifact is fine), on search engines, on Google's other pages (a Google Doc is fine) or in extension stores. On such a page the popup shows no status line either, only the creator button where the page has a creator, such as a YouTube channel. (since GOO-971, 2026-12-13) If the page's creator is in their priority window, a sentence such as "We're checking this author's new posts this week." stands in for the creator button, and the request button still shows: the window covers only new posts, so an older post is checked only when someone asks. Since 2026-12-15 the extension asks the database which pages can be checked (`everything_page_checkable`, explained in migration 224), so a change to that rule reaches every installed extension without a store release. (`src/everything-core/checkablePages.ts`, `utils/pageShape.ts`, `entrypoints/popup/App.tsx`)
- **The creator button**, for example "Check this author's new posts", gives the page's creator a 7-day priority window. It shows on any page that belongs to a creator whose window is closed, whether the page has notes or not. Creators are recognised on Substack publications including custom domains, posts in Substack's reader app (by the post's own publication, which for a guest post is not the author's), Substack profiles, YouTube channels and watch pages, and LessWrong and Alignment Forum authors. A watch page belongs to the channel that uploaded the video, as YouTube's oEmbed endpoint names it. So a collaboration video, which YouTube shows under several channels, belongs to its uploader. (`utils/authorFeed.ts`, `utils/creatorTarget.ts`, `utils/substackCreator.ts`, `utils/prioritizedCreators.ts`)

After you request a page, a small progress card appears in the page and follows the check until its notes are written. New notes appear on the page as they arrive, without a reload. The card comes back if you navigate away and return, for up to a day. The popup shows the same progress in text. When we cannot read a requested YouTube video, the card ends with an exclamation mark and says why: "failed, no captions available" or "failed, the video is age-restricted". It does not promise a retry, because none will come. A video less than a day old without captions is the exception: it shows "failed, will retry", because YouTube may still add automatic captions and the pipeline tries again. (`utils/requestLive.ts`, `components/RequestProgressCard.tsx`, `utils/liveRequests.ts`, `@cn/core/requestProgress.ts`)

A request sends the page's text, which the extension reads on your device. This lets the pipeline check pages it cannot fetch itself. (`utils/pageCapture.ts`)

The popup's footer links to the settings page and unfolds the feedback links.

## Right-click menus

The right-click menu (browsers call it the context menu) has three Common Notes entries on every page, and a fourth on a YouTube watch page. Chrome shows the extension's icon beside its entries, and puts them in a "Common Notes" submenu when more than one applies, so the labels do not repeat the name.

- **Check these words**, over a selection. It asks us to check only the selected text. First a card in the page shows the words and a box where the reader may say why they should be checked. The box is optional, and "Check this" sends the request. The note writer reads the reason as a hint. On a page that cannot show the card, the request goes out at once without a reason. (`utils/passageRequest.tsx`)
- **Check this page**, on a plain right-click.
- **Write a Common Note on this**, over a selection. It opens the note editor on the selected text. When no editor can open, for example on a YouTube page without a video, the toolbar button shows an exclamation mark for a few seconds.
- **Write a note on this video**, on a plain right-click on a YouTube watch page, including the browser's own menu over the player, which YouTube shows on a second right-click. It opens the video note editor at the current time.

A request for a whole page is not sent when it is not needed. If the page has already been read in full, a small card in the page says "This page has already been checked." A page that has an item only because of a reader's note or a checked paragraph still accepts the request. A request on selected words is always sent, because a whole-page check can find no claim in a passage, or rate it true and skip it. On a page already read in full, the page goes back in the queue, the note writer checks only the passages readers asked about, and the progress card follows that one passage. A sent request starts the progress card described above. On a page that cannot show a card, such as a browser settings page, the toolbar icon flashes a tick, or an exclamation mark when the request failed. (`entrypoints/background.ts` `requestNoteOnSelection`, `utils/requestInfo.ts`, `components/StatusOverlay.tsx`)

Writing works on any website. On a page we do not cover, the click gives the extension temporary access to that tab (Chrome's **activeTab** permission), which lets it start the note editor there. The page's item is created only when you post. Once you post, the page becomes covered and your note appears about a second after the editor closes, without waiting for the background's sync. If the extension cannot reach the page at all, for example a browser settings page, the toolbar icon flashes an exclamation mark. (`utils/mountWriteAnywhere.tsx`, `ensurePageItem` in `src/everything-core/items.ts`)

## Three-dot menus

YouTube and Substack each have a three-dot menu on every video or post. The extension adds up to two rows at the top of these menus, above a divider:

- **Check this video** or **Check this post** asks us to check that video or post, like the popup's button. It is left out when we have read the page in full, or when you already asked for it.
- **Check this youtuber's new videos** or **Check this author's new posts** gives the creator a 7-day priority window, like the popup's creator button. It is left out while the window is open, and when the card does not link its creator.
- **Write a note at 12:34**, only in the menu under the playing video, opens the note editor for a stretch of the video (see the YouTube section). It sits right after "Check this video" and is never left out, except on a live stream.

The menus that get the rows are the menu on a video card in any YouTube listing, including search results and the cards beside a playing video, the menu under the playing video, the menu on a post in Substack's feed, the menu in an open post's action bar, and the menu at the top of a post opened from Substack's feed or inbox, which Substack shows as an overlay at `substack.com/home/post/p-…` or `substack.com/inbox/post/…`. A Substack Note, in the feed or on its own page, gets "Check this note" and its author's row (since 2026-12-14; before, Notes got no rows). Substack video clips, YouTube Shorts, playlists and comments get no rows, because we do not check them. A Substack profile's own menu, the one beside Subscribe and Message, gets only "Check this author's new posts", for the publication Substack's profile API names. Substack's Share and Restack menus get no rows either. So a logged-out reader sees no rows on an open Substack post, because Substack shows such a reader only those two menus there. On Substack the extension decides which post a menu is about by walking up from the menu's button to the nearest item of the page, such as a post or a Note in the feed. A post item is about the one post it links, and an item that links two different posts gets no rows. A button outside every item is about the open post when the page is one, and about the author when the page is a profile. After a click the menu closes and the progress card follows the check, as for the right-click menu's "Check this page". A row in the menu of the page you have open runs exactly that. A row on a card in a listing sends only the page's address, because the extension cannot read a page that is not open, and the progress card for it appears on the listing (since 2026-12-10; before, a small card only said "Checking this video now."). The rows take the site's own colours, fonts and icon alignment, and the arrow keys move through them together with the site's own rows. The approach is copied from Tidy Web, another Happy Squid extension, which adds its "Block channel" rows to the same menus. (`utils/menuRows.ts`, `utils/youtubeMenuRows.ts`, `utils/substackMenuRows.ts`)

On x.com, the More menu of a tweet without a note gets **Check this post**. The request carries the tweet's address and its words, read off the page, so the check does not depend on fetching x.com. The background files it and shows the same progress card as for the open page, whatever site the row is on. On x.com its badge sits higher than elsewhere, just above X's Grok button, which otherwise covers it. When the check has written notes, the list of noted tweets is fetched again at once, so the new note shows as a card on its tweet. A tweet has no creator row. One device can ask for 5 tweets a day, counted on the device (`TWEET_CHECKS_PER_DAY`); the sixth press says so. Each check starts a Claude on our side, which is why there is a cap at all. (`utils/xMenuRows.ts`, `utils/notedTweets.ts`)

Substack newsletters on their own domain, such as astralcodexten.com, get the same rows. The extension recognises such a site by the publication data Substack puts into every page. A post's creator row names the post's own publication. For a post on a custom domain that is not the open page, the background reads that from one of the domain's pages once and keeps it. (`entrypoints/generic.content.ts`, `utils/substackCreator.ts`, `utils/substackPostCreator.ts`)

## Privacy

**Whether a page has notes is decided on your device.** The background keeps a local copy of every covered page address. A content script checks the page against that copy before it makes any request to our server. Ordinary browsing on a page without notes therefore never contacts our server. Only on a fresh install, before the first sync has finished, does the extension ask the server directly. (`utils/coveredPages.ts`, `utils/mountInlineNotes.tsx`)

**Which tweets have a note is decided on your device too.** A device that has opened x.com at least once keeps a list of the ids of the tweets noted in the last 90 days, about 80 KB, fetched whole once a day and topped up every 5 minutes. The content script checks each tweet on the page against that list, and asks our server only for the notes of a tweet that is on it. Scrolling X therefore tells us nothing about the tweets you see, except the few that carry one of our notes. A device that never opens x.com fetches no list. No visit is recorded on x.com. (`utils/notedTweets.ts`)

**Visit recording.** When you open a post or video on Substack, YouTube, LessWrong, the Alignment Forum or the EA Forum, the extension can save one row saying which link was opened and which creator it belongs to. This happens whether or not the page has notes, because the counts tell the team where notes are needed. The row carries no account. It does carry a **reader hash**: a hash of a random secret that exists only on your device, combined with the creator's feed address. That gives one value per browser and per creator. The team can count how many different people read a creator, but the rows about two creators cannot be joined into one person's reading. The secret is never sent anywhere and is not replaced when you sign out. Only the background writes these rows. A post on a custom domain that you open in Substack's reader app, for example substack.com/@jasmine/p-209624138, is saved under its own address, jasmi.news/p/…. The reader page on substack.com describes you rather than the publication, so the background reads the creator from the post's own page, fetched without cookies, once per custom domain. (`utils/linkVisits.ts`, `utils/visitReader.ts`, `src/everything-core/readers.ts`, `utils/substackPostCreator.ts`)

**Recording starts only after you were asked.** After a fresh install, the background opens a welcome tab once. It explains Common Notes and asks whether we may save the posts you visit. Nothing is recorded until that question has been answered or you have opened the settings page. The flag is `cn:welcomeSeen`. An install that went through the older settings-page onboarding (`cn:settingsOnboardingDone`) is treated as already welcomed. After that, recording follows the per-site checkboxes. (`entrypoints/welcome/App.tsx`, `entrypoints/background.ts`, `utils/settings.ts`)

**The EA Forum has its own checkbox, which follows the other forum's for earlier readers.** The EA Forum was added on 2026-11-09 (GOO-745), after many readers had answered a welcome page that named only Substack, YouTube, LessWrong and the Alignment Forum. A reader without an EA Forum answer of their own gets the answer they gave for LessWrong and the Alignment Forum: someone who said yes is recorded on the EA Forum too, and someone who said no is not (Jim, 2026-11-17). Until 0.6.1 the EA Forum was off for all of them. Today's welcome page names the EA Forum and stores the reader's answer for every site. The forum's post author comes from the forum's API, and when the EA Forum's bot check refuses that request, from the author link in the post's header. (`utils/settings.ts`, `utils/linkVisits.ts`, `utils/creatorTarget.ts`)

Usage events, such as "installed", a once-a-day "active" signal, and "notes shown", are sent with a random device id and are not gated on the welcome question. (`utils/analytics.ts`)

## The settings page

The settings page opens from the popup. It contains:

- On Safari only, how to allow Common Notes on every website.
- One checkbox for sharing which posts you open. It stands for all three site kinds at once.
- Your account: sign in, or the email you are signed in with and a sign-out button.
- Feedback: a feedback form and two call-booking pages, one for US hours and one for European hours (`utils/feedbackLinks.ts`).
- Advanced settings, folded away: the listing badges on or off, margin or classic style, the display choice for each status, the rating button colours (colourful by default, or all blue), and the per-site visit checkboxes.

(`entrypoints/options/App.tsx`)

Most settings are stored in the browser's synced storage, so they follow you across devices. A write stores only the keys you changed. A setting you never touched therefore stays absent and follows its default, so when we change a default it reaches you too. (`patchSyncObject` in `utils/settings.ts`)

## Signing in

You can vote and write notes without signing up. The first time you do, the extension quietly creates an **anonymous account**, a Supabase account with no email, for this browser. If you sign in later, that account is upgraded in place and keeps your votes and notes. A browser that has held a real account before does not get an anonymous one. It asks you to sign in instead, so your activity is not split across two accounts. (`ensureUser` in `src/everything-core/auth.ts`, `src/everything-features/auth/useActingUser.ts`)

There are two ways to sign in. With email, you type your address and then the 6-digit code we email you, with no link to click. With X, a login window opens. The sign-in form lives on the settings page. It also folds into a note card when you need to sign in to vote or write, so you are never sent to the toolbar. A half-finished email sign-in is remembered for an hour, so you can switch to your mail and come back. (`components/LoginPanel.tsx`, `components/OverlayLoginGate.tsx`, `src/everything-features/auth/SignInForm.tsx`)

## Safari

Safari loads an extension only from inside a Mac app, which we build from `src/everything-extension/safari/`. Three things differ for a Safari reader:

- **Site access.** Safari grants no website at install. You allow sites from the extension's toolbar button, and until you do, the extension shows nothing there. The welcome page and the settings page tell you to choose "Always Allow on Every Website". They have no button, because Safari ignores an extension's own request for that access. (`components/SafariSiteAccess.tsx`)
- **Sign-in.** Safari has no way to run the X login window, so only email sign-in is offered. (`components/LoginPanel.tsx`)
- **Settings do not sync** across devices, because Safari's synced storage behaves like local storage.

## Deliberate decisions

Each entry says what we chose, why, and when. Please do not undo one of these without asking Jim.

- **There is no way to hide notes on one site.** Notes show on every site that has them. A "Hide notes on this site" switch existed for two days and was removed on Jim's call. (2026-08-17)
- **Access to every site is required at install.** It replaced a flow where you granted each site separately. That flow meant a newly covered site showed nothing until you granted it. Now a new site goes live on every install through the sync. Chrome disabled existing installs on that update until the reader approved the wider permission. (2026-07-30 and 2026-08-15)
- **No in-page cards offer a request or a creator follow.** Those cards were removed in GOO-71. Before that, each one showed only once per page or per creator. The popup and the right-click menu are now the ways to ask. (2026-08-31)
- **The note-count card is gone.** It was removed in GOO-242, when the coloured markers and the per-status display choices arrived. The only in-page cards left are the request confirmation and the request progress card. (2026-09-29)
- **No request is offered for content we already handle.** A page read in full gets no request button. The right-click request answers with an explanation instead. A page that has only a reader's note or a checked paragraph can still be requested. The request button also shows only on posts and videos, not on channel pages, inboxes or profiles. (2026-08-25) The right-click request follows the same rule since GOO-971 (2026-12-13): on a page that cannot be checked it answers with an explanation instead, and the database refuses such a request too. Before, it sent any page, and the items for youtube.com/ and the like made every link to those pages show a "checked" badge, such as YouTube's own logo. Until 2026-11-26 a page whose creator was in their priority window got no request button either. But the window covers only new posts, and since migration 199 the notewriters see only posts dated today or yesterday, so an older post by such a creator could not be checked at all (Jim, 2026-11-26).
- **An outage shows nothing.** If our server cannot be reached, the page and the popup do not claim that a page is unchecked or offer a request for it. (2026-08-25)
- **Visit recording is inert until the reader was asked.** First this was the settings-page onboarding (2026-08-18). Since GOO-62 it is the welcome tab's question (2026-08-31). Visits are counted on pages without notes too, because those counts show where notes are needed.
- **Visits carry a per-creator reader hash, never one id per reader.** This lets us count readers per creator while keeping a person's reading across creators unlinkable. (GOO-135)
- **Default display: helpful open, needs ratings collapsed, not helpful dot only.** This was Jim's call when the per-status choices replaced two checkboxes. Everyone started from the new defaults once. (GOO-239, 2026-09-29)
- **A card opens by itself only within 200 px of its passage.** A card further away would sit beside unrelated text. (2026-09-29)
- **The margin follows the minisite's rules.** The extension and the minisites share one layout function. By default dots stay beside their words and a card covers the dot column unless that would hide another dot, in which case it sits beside the dots. Two advanced settings let a reader make dots move down below an open card, and pick where the card sits. (Jim, GOO-443, 2026-10-16)
- **A closed card stays closed on later visits**, and a card that opened by itself closes only through its close button. You see only one card you opened at a time. (2026-09-29 and 2026-10-01)
- **Settings writes store only the keys you changed.** Writing the whole merged settings object kept the note-count card switched on for early installs after its default changed. (2026-09-29)
- **Margin style is the default.** The note opens beside the text instead of on top of it. (GOO-66, 2026-08-31)
- **You can vote and write without signing up**, through anonymous accounts (GOO-64). A browser that has signed in before must sign in again rather than get a second, anonymous account. (2026-08-31)
- **Safari offers email sign-in only, and its access prompt has no button.** Safari cannot run the X login, and it ignores an extension's own request for site access. (2026-09-30)
- **A YouTube pin opens its note without moving the video.** Before, a click on a pin moved the video to the claim, which lost the reader's place in the video when they only wanted to read the note. The card offers a button to move there instead, and a double click on the pin moves there at once. (Anton's feedback, GOO-447, 2026-10-19)
- **A person's own note on a video is tied to a stretch of time, never to caption lines.** It is written from the three-dot menu under the video or the right-click menu, not from a new button in YouTube's player controls, which would compete with YouTube's own buttons and shortcuts. (Jim, GOO-746, 2026-11-09)
- **Substack's Share and Restack menus get no rows.** Only the three-dot menus do. (Jim, GOO-747, 2026-11-09)
- **When a second copy of the generic script reaches a tab, the newest copy takes over.** The old copy shuts itself down. Before, the new copy quit on arrival because a copy was already there, while that old copy had shut down too, so the tab was left with none. (GOO-645, 2026-11-09)
- **The three-dot menus offer the same two requests as the popup**, with the popup's rules for when to leave them out. Anton suggested copying Tidy Web's menu rows, because a reader looks for actions on a video or post in its own menu. (GOO-447, 2026-10-19)
- **On YouTube, collapsed notes pop up during playback like open ones.** By default that covers notes that need more ratings, which are most notes on videos. A video has no text beside it where a collapsed card could wait, so before this they only showed on a pin click. Not-helpful notes, set to dot only, keep just their pin. (Jim, GOO-447, 2026-10-19)
- **The request button says "Check", not "Request".** "Request notes" sounded like we might get to it in a week, while a requested page is checked within minutes. (Anton's feedback, GOO-447, 2026-10-19)
- **Development builds reload themselves.** A dev build checks every 30 seconds whether a newer build has landed on disk and reloads if so. This replaced a check that opened a probe tab in Jim's browser and pulled his laptop's focus to Chrome, which he asked to be rid of. (2026-08-25)
