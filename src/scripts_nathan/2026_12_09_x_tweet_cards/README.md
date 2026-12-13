# Common Notes cards on x.com: how it was checked (2026-12-09)

The extension's x.com script (`src/everything-extension/entrypoints/x.content.tsx`, migration 214) was run on the real x.com in headless Chromium, without an X account, before the migration was applied to production.

## What the pictures show

- `card-collapsed.png`: https://x.com/DocumentingBTC/status/2129224736848916648, a tweet our X notewriter wrote a note on. X does not show that note (it needs more ratings there). The card waits behind one line, because a note that needs ratings is set to "collapse" by default.
- `card-open.png`: the same card after "Show the note on this post".
- `card-voted.png`: after a press on Yes. The vote was written to production's `everything_votes` (HTTP 201), the count showed, and a second press took it back (HTTP 204). No vote is left behind.
- `check-this-post-menu.png`: the More menu of a tweet on https://x.com/NASA with our row above X's own.
- `check-this-post-asked.png`: the confirmation after the row was pressed on https://x.com/NASA/status/2130037478379663637. The request landed in production's `everything_note_requests` at 07:26:01 UTC, the Claude note writer on hq took it 6 seconds later and finished in 30 seconds for $0.20, and found nothing to note.

## How the backend was stood in for

Production does not have migration 214 yet, so the build under test talked to a small local proxy instead of Supabase. The proxy passed every request through to production unchanged, except the two new functions, `x_tweet_note_ids` and `x_tweet_notes`. Those it answered from the migration file itself, run in an in-process Postgres (PGlite) that held a read-only copy of the real rows: the 3,802 X notes of the last 91 days with their twins, and the 8 Common Notes posts on x.com with their notes. So the SQL that ran is the SQL in `migrations/214_tweet_notes.sql`, on real data, and votes and requests went to production for real.

The proxy's log confirms the privacy rule: on a page with 4 tweets it was asked for the notes of 1 tweet id, the one on the device's list.

## What this did not check

- A logged-in home timeline. X shows a visitor without an account one tweet's page and a profile's timeline, which is where the two saved fixtures in `src/everything-extension/utils/fixtures/` come from. A quoted tweet is covered only by a hand-written test case.
- Firefox and Safari. Both builds compile; neither was opened on x.com.
- X's dark themes. The card follows the page theme through the same code as every other overlay.
