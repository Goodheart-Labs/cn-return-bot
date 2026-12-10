"""Ranks the political TikTok accounts by their videos with a million views or more.

    python3 src/scripts_jim/2026_12_02_political_tiktok_channels/build.py [rows.json]

It reads accounts.json, which holds the handle, kind, leaning and country of
each account, and the files that fetch.py saved in ~/dev/data/goo-904/accounts/.
It writes README.md, and with a path as argument also the ranking as a JSON
file for the dashboard page.

A video counts when it was posted inside the window and TikTok shows it with a
million views or more. TikTok rounds these counts to one decimal of a million,
so the line is in fact a little under a million.
"""

import json
import statistics
import sys
from collections import defaultdict
from datetime import datetime
from pathlib import Path

FOLDER = Path(__file__).parent
DATA_FOLDER = Path.home() / "dev/data/goo-904/accounts"
MILLION = 1_000_000
README_ROWS = 60
SHORT_TABLE_ROWS = 30
NEWS_OUTLET = "News outlet"
KIND_LABELS = {
    "commentator": "Commentator",
    "politician": "Politician",
    "campaign-or-party": "Campaign or party",
    "government": "Government",
    "advocacy": "Advocacy group",
    "media-brand": "Partisan media brand",
    "show-or-podcast": "Show or podcast",
    "satire": "Satire or late night",
    "news-outlet": NEWS_OUTLET,
}
LEANING_LABELS = {"left": "Left", "right": "Right", "other": "Neither"}


def read_saved(handle: str) -> dict | None:
    path = DATA_FOLDER / f"{handle.lower()}.json"
    return json.loads(path.read_text()) if path.exists() else None


def ranking_row(label: dict, saved: dict, window_start: datetime, read_at: datetime) -> dict:
    videos = [video for video in saved["recent_videos"] if video["views"] is not None]
    views = [video["views"] for video in videos]
    top = max(videos, key=lambda video: video["views"], default=None)
    million_videos = sum(1 for count in views if count >= MILLION)
    return {
        "handle": saved["handle"],
        "name": saved["name"],
        "kind": KIND_LABELS[label["type"]],
        "leaning": LEANING_LABELS[label["leaning"]],
        "country": label["country"],
        "followers": saved["followers"],
        "videos": len(videos),
        "million_videos": million_videos,
        "million_share": round(million_videos / len(videos), 3) if videos else 0,
        "views": sum(views),
        "median_views": int(statistics.median(views)) if views else 0,
        "top_views": top["views"] if top else 0,
        "top_video": f"https://www.tiktok.com/@{saved['handle']}/video/{top['id']}" if top else "",
        "profile": f"https://www.tiktok.com/@{saved['handle']}",
        "window_start": f"{window_start:%Y-%m-%d}",
        "read_on": f"{read_at:%Y-%m-%d}",
    }


def short(number: int) -> str:
    if number >= 1e9:
        return f"{number / 1e9:.1f}B"
    if number >= 1e6:
        return f"{number / 1e6:.1f}M"
    if number >= 1e3:
        return f"{number / 1e3:.0f}K"
    return str(number)


def group_table(rows: list[dict], field: str, heading: str) -> list[str]:
    groups = defaultdict(list)
    for row in rows:
        groups[row[field]].append(row)
    lines = [f"| {heading} | Accounts | Videos with 1M+ views | Views on all videos |", "|---|---:|---:|---:|"]
    for name, members in sorted(groups.items(), key=lambda group: -sum(row["million_videos"] for row in group[1])):
        lines.append(f"| {name} | {len(members)} | {sum(row['million_videos'] for row in members):,} | {short(sum(row['views'] for row in members))} |")
    return lines


labels = json.loads((FOLDER / "accounts.json").read_text())
saved_accounts = [(label, read_saved(label["handle"])) for label in labels]
not_read_yet = [label["handle"] for label, saved in saved_accounts if saved is None]
failed = [(label["handle"], saved["error"]) for label, saved in saved_accounts if saved and "error" in saved]
readable = [(label, saved) for label, saved in saved_accounts if saved and "error" not in saved]
window_start = min(datetime.fromisoformat(saved["window_start"]) for _, saved in readable)
read_at = max(datetime.fromisoformat(saved["read_at"]) for _, saved in readable)
rows = sorted((ranking_row(label, saved, window_start, read_at) for label, saved in readable), key=lambda row: (-row["million_videos"], -row["views"]))
for position, row in enumerate(rows, start=1):
    row["rank"] = position
window = f"{window_start:%-d %B %Y} to {read_at:%-d %B %Y}"

TABLE_HEAD = [
    "| # | Account | Kind | Leaning | Country | Followers | Videos | With 1M+ views | Views on all videos | Median views |",
    "|---:|---|---|---|---|---:|---:|---:|---:|---:|",
]


def ranking_table(members: list[dict], limit: int) -> list[str]:
    return TABLE_HEAD + [
        f"| {row['rank']} | {row['name']} (@{row['handle']}) | {row['kind']} | {row['leaning']} | {row['country']} | {short(row['followers'])} | "
        f"{row['videos']:,} | {row['million_videos']:,} | {short(row['views'])} | {short(row['median_views'])} |"
        for row in members[:limit]
    ]


without_news = [row for row in rows if row["kind"] != NEWS_OUTLET]
us_without_news = [row for row in without_news if row["country"] == "US"]
readme = [
    "# The biggest political TikTok channels",
    "",
    f"Jim wanted a sense of what political TikTok looks like (GOO-904). This ranks {len(rows)} political accounts by one measure: "
    "the number of videos an account posted in the window that TikTok shows with a million views or more. "
    "Ties are broken by the views on all of the account's videos from the window. The column # is the place among all accounts.",
    "",
    f"Window: videos posted from {window}.",
    "",
    "The same numbers as a page that can be sorted and filtered: https://claude.ai/artifact/RmPf7nWyhTj58y8NuALJeg",
    "",
    f"## The top {SHORT_TABLE_ROWS} without news outlets",
    "",
    "News outlets post thousands of videos on every subject, so they fill most of the overall top. This table leaves them out.",
    "",
    *ranking_table(without_news, SHORT_TABLE_ROWS),
    "",
    f"## The top {min(README_ROWS, len(rows))} of all accounts",
    "",
    *ranking_table(rows, README_ROWS),
    "",
    "## By leaning, US accounts without news outlets",
    "",
    *group_table(us_without_news, "leaning", "Leaning"),
    "",
    "## By leaning, all accounts",
    "",
    *group_table(rows, "leaning", "Leaning"),
    "",
    "## By kind of account",
    "",
    *group_table(rows, "kind", "Kind"),
    "",
    "## How it was made",
    "",
    "1. `accounts.json` is the list of accounts with a kind, a leaning and a country for each. Three research agents and Claude collected the candidates "
    "from rankings, studies and news reports. Kind and leaning are a judgement per account.",
    "2. `fetch.py` reads each account's public profile and every video it posted in the last 91 days, with TikTok's view count, and saves one file per account "
    "in `~/dev/data/goo-904/accounts/`. It uses yt-dlp, which pages through TikTok's own web listing without a login.",
    "3. `review.py` lists the handles that turned out to be someone else's small or empty account, and removes them from the list. "
    "More than a third of the roughly 520 candidate handles were such wrong guesses.",
    "4. `build.py` counts and ranks, and writes this file and the data file of the page.",
    "",
    "## What it leaves out",
    "",
    "- An account that no ranking, study or news report named is missing, however big it is. Creators who are only known on TikTok are the likeliest gap, "
    "above all on the right, in Spanish and outside the United States.",
    "- TikTok rounds view counts. Above a million it gives one decimal of a million, so the line of a million is in fact a little below it.",
    "- Videos from the last few days have not finished collecting views.",
    "- News outlets post about much more than politics, and all of their videos are counted.",
    "- Accounts that are private or hide their videos from visitors without a login could not be read. The largest is TizzyEnt with 8 million followers.",
    "- The countries outside the English-speaking world are a sample of well-known politicians for scale, not a survey.",
]
(FOLDER / "README.md").write_text("\n".join(readme) + "\n")

if len(sys.argv) > 1:
    made_by = [
        {"label": "build.py", "value": Path(__file__).read_text(), "type": "code", "lang": "python"},
        {"label": "Input", "value": f"TikTok's own listing of each account's videos, read with fetch.py until {read_at:%-d %B %Y %H:%M} UTC"},
        {"label": "Window", "value": window},
    ]
    Path(sys.argv[1]).write_text(json.dumps({"rows": rows, "meta": made_by}, ensure_ascii=False))
print(f"{len(rows)} accounts ranked, {len(failed)} could not be read, {len(not_read_yet)} not read yet; window {window}")
