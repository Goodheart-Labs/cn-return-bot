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
KIND_LABELS = {
    "commentator": "Commentator",
    "politician": "Politician",
    "campaign-or-party": "Campaign or party",
    "government": "Government",
    "advocacy": "Advocacy group",
    "media-brand": "Partisan media brand",
    "show-or-podcast": "Show or podcast",
    "satire": "Satire or late night",
    "news-outlet": "News outlet",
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

readme = [
    "# The biggest political TikTok channels",
    "",
    f"Window: videos posted from {window}. {len(rows)} accounts were read.",
    "",
    "The measure is the number of videos an account posted in the window that TikTok shows with a million views or more. "
    "Ties are broken by the views on all of the account's videos from the window.",
    "",
    f"## The top {min(README_ROWS, len(rows))}",
    "",
    "| # | Account | Kind | Leaning | Country | Followers | Videos | With 1M+ views | Views on all videos | Median views |",
    "|---:|---|---|---|---|---:|---:|---:|---:|---:|",
]
for row in rows[:README_ROWS]:
    readme.append(
        f"| {row['rank']} | {row['name']} (@{row['handle']}) | {row['kind']} | {row['leaning']} | {row['country']} | {short(row['followers'])} | "
        f"{row['videos']:,} | {row['million_videos']:,} | {short(row['views'])} | {short(row['median_views'])} |"
    )
readme += ["", "## By leaning", "", *group_table(rows, "leaning", "Leaning"), "", "## By kind of account", "", *group_table(rows, "kind", "Kind")]
if failed:
    readme += ["", "## Accounts that could not be read", ""] + [f"- @{handle}: {error}" for handle, error in failed]
(FOLDER / "README.md").write_text("\n".join(readme) + "\n")

if len(sys.argv) > 1:
    made_by = [
        {"label": "build.py", "value": Path(__file__).read_text(), "type": "code", "lang": "python"},
        {"label": "Input", "value": f"TikTok's own listing of each account's videos, read with fetch.py until {read_at:%-d %B %Y %H:%M} UTC"},
        {"label": "Window", "value": window},
    ]
    Path(sys.argv[1]).write_text(json.dumps({"rows": rows, "meta": made_by}, ensure_ascii=False))
print(f"{len(rows)} accounts ranked, {len(failed)} could not be read, {len(not_read_yet)} not read yet; window {window}")
