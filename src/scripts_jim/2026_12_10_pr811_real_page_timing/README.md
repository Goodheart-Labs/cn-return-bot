# Real-page timings of PR 811 (GOO-939)

Greg's PR 811 makes the extension's note placement cheaper. This folder times
it on real pages that carry our notes, against the production backend, in
headless Chromium on the devbox.

- `instrument.ts` adds timing logs to the extension (every step of the notes
  mount, every redraw, the time spent in the page-change observer). Every
  variant gets the same logs. `instrumentBadges.ts` adds the steps of the
  listing badges' setup.
- `build.sh` builds `main`, `filter` (main plus only Greg's filter for page
  changes) and `greg` (main plus all four of Greg's extension changes). The
  patches are `greg-filter-only.patch` and `greg-extension.patch`.
- `measure.ts` opens each page in a fresh profile, scrolls to the bottom in
  20 seconds and then sits for 30 seconds. `results.jsonl` holds 36 runs (4
  pages, 3 variants, 3 rounds, 2026-12-10). `results-parallel.jsonl` holds 18
  runs comparing notes that wait for the badges with notes that start beside
  them, with the page loaded once before (`WARM=1`).

## Results

Times are medians of 3 runs. Redraws are counted during the minute after the
first notes appeared.

| Page | Notes, article size | Note on screen (ms after page start) main / filter / greg | Matching quotes to the page on first draw (ms) | Redraws per minute main → filter | One redraw (ms) |
| --- | --- | --- | --- | --- | --- |
| Zvi, Childhood and Education #22 | 19 notes, 41k chars | 5718 / 5683 / 5796 | 18 / 19 / 18 | 1 → 0 | 12 |
| Deep Left, For Israel to survive | 41 notes, 68k chars | 6766 / 7516 / 6970 | 23 / 24 / 26 | 1 → 0 | 18 |
| Liron Shapira, Anthropic's AI | 3 notes, 157k chars | 10873 / 11832 / 11826 | 52 / 62 / 45 | 52 → 0 | 27 |
| LessWrong, AI #189 | 16 notes, 98k chars | 4844 / 4487 / 4686 | 28 / 32 / 37 | 5 → 6 | 21 |

- The time until the first note shows does not change with any of Greg's
  changes. The differences are noise from the network and the host page.
- Greg's filter removes the redraws caused by changes outside the article. On
  Liron Shapira's post something outside the article changes once a second,
  so main redraws all notes 52 times a minute, about 1.7 seconds of work a
  minute. On LessWrong the changes are inside the article element, so the
  filter changes nothing there.
- The observer's own cost with the filter is under 25 ms a minute.

Where the time to the first note goes on a Substack post (Zvi, main):
the page's own loading until our script starts, about 2 s; the listing badges'
setup, about 2.4 s; the covered-page check, 0.24 s; the item lookup, 0.23 s;
the notes query, 0.52 s; the first draw, 0.2 s, of which matching the quotes
takes 18 ms.

Starting the notes beside the badges (`results-parallel.jsonl`): from the
moment our script starts until the note is on screen, median 3.85 s before
and 3.2 s after over all 9 runs each. Zvi 3.85 → 3.31 s, Deep Left 3.56 →
3.60 s, LessWrong 4.04 → 1.98 s. On Substack the badges' setup keeps the
page's main thread busy, so the notes' own steps slow down while it runs.
Inside that setup, our own work on the 11,400 addresses of checked pages
takes about 85 ms in Bun. Most of the 2 seconds is the host page's own
JavaScript, which runs between our steps.

## Server side

`page_reads` holds every page and listing the services read from
2026-11-12 to 2026-11-19: 98,664 reads. Not one read of an address overlapped
in time with another read of the same address. So Greg's shared downloads in
the fetch service would have saved no download in that week.
