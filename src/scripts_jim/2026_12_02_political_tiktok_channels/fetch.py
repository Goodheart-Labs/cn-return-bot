# /// script
# dependencies = ["yt-dlp[default,curl-cffi]", "requests"]
# ///
"""Reads TikTok accounts: the profile numbers and every video of the last 3 months.

    uv run src/scripts_jim/2026_12_02_political_tiktok_channels/fetch.py [--refresh] [handle...]

Without handles it reads every account in accounts.json. Each account ends as one
file in ~/dev/data/goo-904/accounts/. An account that already has a file is
skipped unless --refresh is given, so a run that stopped can be started again.

The videos come from yt-dlp's listing of the account, which pages backwards in
time through TikTok's own web API and needs no login. The profile numbers come
from the JSON that TikTok embeds in the public profile page. TikTok rounds a
video's view count: above a million it gives one decimal of a million, below
that hundreds.

A handle that does not exist is expected here, because many candidates are
guesses. Such an account gets a file with an "error" field, and the summary at
the end lists them. That is a deliberate choice: one bad guess must not stop a
run over hundreds of accounts.
"""

import json
import re
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path

import requests
import yt_dlp

FOLDER = Path(__file__).parent
DATA_FOLDER = Path.home() / "dev/data/goo-904/accounts"
WINDOW_DAYS = 91
# The listing is newest first. A few older videos can sit between newer ones, so
# the reading stops only after this many videos in a row that are too old.
OLD_VIDEOS_BEFORE_STOP = 5
ACCOUNTS_AT_ONCE = 6
ATTEMPTS = 3
SECONDS_BETWEEN_ATTEMPTS = 20
REQUEST_TIMEOUT_SECONDS = 30
BROWSER_USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
# yt-dlp raises an error with these words for an account that exists and has posted nothing.
NO_VIDEOS_MESSAGE = "does not have any videos posted"
# yt-dlp raises an error with these words when the account hides its videos from visitors who are not logged in.
HIDDEN_VIDEOS_MESSAGE = "private or all of their videos are private"
EMBEDDED_JSON = re.compile(r'<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">(.*?)</script>', re.S)


class AccountMissing(Exception):
    """TikTok answered, and it has no public account under this handle."""


def read_profile(handle: str) -> dict:
    response = requests.get(f"https://www.tiktok.com/@{handle}", headers={"User-Agent": BROWSER_USER_AGENT}, timeout=REQUEST_TIMEOUT_SECONDS)
    response.raise_for_status()
    embedded = EMBEDDED_JSON.search(response.text)
    if not embedded:
        raise RuntimeError(f"the profile page of {handle} has no embedded data, which is what a bot check looks like")
    detail = json.loads(embedded.group(1))["__DEFAULT_SCOPE__"]["webapp.user-detail"]
    if "userInfo" not in detail:
        raise AccountMissing(f"TikTok shows no such account (status {detail.get('statusCode')}: {detail.get('statusMsg')})")
    user, stats = detail["userInfo"]["user"], detail["userInfo"]["statsV2"]
    return {
        "handle": user["uniqueId"],
        "name": user["nickname"],
        "verified": user["verified"],
        "bio": user["signature"],
        "language": user.get("language"),
        "private": user["privateAccount"],
        "followers": int(stats["followerCount"]),
        "likes": int(stats["heartCount"]),
        "videos_ever": int(stats["videoCount"]),
    }


def video_record(entry: dict, posted: datetime) -> dict:
    return {
        "id": entry["id"],
        "posted": posted.isoformat(),
        "views": entry.get("view_count"),
        "likes": entry.get("like_count"),
        "shares": entry.get("repost_count"),
        "comments": entry.get("comment_count"),
        "seconds": entry.get("duration"),
        "text": entry.get("description") or entry.get("title"),
    }


def list_recent_videos(handle: str, oldest: datetime) -> list[dict]:
    options = {"extract_flat": True, "quiet": True, "no_warnings": True}
    with yt_dlp.YoutubeDL(options) as downloader:
        listing = downloader.extract_info(f"https://www.tiktok.com/@{handle}", process=False)
        videos, old_in_a_row = [], 0
        for entry in listing["entries"]:
            posted = datetime.fromtimestamp(entry["timestamp"], tz=timezone.utc)
            if posted < oldest:
                old_in_a_row += 1
                if old_in_a_row >= OLD_VIDEOS_BEFORE_STOP:
                    break
                continue
            old_in_a_row = 0
            videos.append(video_record(entry, posted))
        return videos


def read_recent_videos(handle: str, oldest: datetime) -> list[dict]:
    """yt-dlp reports an empty account and an account with hidden videos as errors.
    The first is an account with no videos, and the second is an account we cannot read."""
    try:
        return list_recent_videos(handle, oldest)
    except yt_dlp.utils.YoutubeDLError as refused:
        if NO_VIDEOS_MESSAGE in str(refused):
            return []
        if HIDDEN_VIDEOS_MESSAGE in str(refused):
            raise AccountMissing("the account hides its videos from visitors who are not logged in") from refused
        raise


def read_account(handle: str, oldest: datetime) -> dict:
    profile = read_profile(handle)
    if profile["private"]:
        raise AccountMissing("the account is private")
    return {**profile, "read_at": datetime.now(timezone.utc).isoformat(), "window_start": oldest.isoformat(), "recent_videos": read_recent_videos(profile["handle"], oldest)}


def read_account_with_retries(handle: str, oldest: datetime) -> dict:
    """TikTok sometimes refuses a request for a moment, so a failed read is tried again.
    A missing account is not tried again, because TikTok did answer."""
    for attempt in range(1, ATTEMPTS + 1):
        try:
            return read_account(handle, oldest)
        except AccountMissing as missing:
            return {"handle": handle, "error": str(missing)}
        except Exception as failure:  # noqa: BLE001, the last failure is recorded in the account's file and listed at the end
            last_failure = f"{type(failure).__name__}: {failure}"
            if attempt < ATTEMPTS:
                time.sleep(SECONDS_BETWEEN_ATTEMPTS)
    return {"handle": handle, "error": last_failure, "may_work_later": True}


def save_account(handle: str, oldest: datetime) -> str:
    account = read_account_with_retries(handle, oldest)
    (DATA_FOLDER / f"{handle.lower()}.json").write_text(json.dumps(account, ensure_ascii=False, indent=1))
    if "error" in account:
        return f"{handle}: FAILED, {account['error'][:160]}"
    return f"{handle}: {account['name']}, {account['followers']:,} followers, {len(account['recent_videos'])} videos in the window"


arguments = sys.argv[1:]
refresh = "--refresh" in arguments
handles = [argument.lstrip("@") for argument in arguments if not argument.startswith("--")]
if not handles:
    handles = [account["handle"] for account in json.loads((FOLDER / "accounts.json").read_text())]
DATA_FOLDER.mkdir(parents=True, exist_ok=True)
to_read = [handle for handle in handles if refresh or not (DATA_FOLDER / f"{handle.lower()}.json").exists()]
window_start = datetime.now(timezone.utc) - timedelta(days=WINDOW_DAYS)
print(f"{len(to_read)} accounts to read, {len(handles) - len(to_read)} already saved, window starts {window_start:%Y-%m-%d}", flush=True)
with ThreadPoolExecutor(max_workers=ACCOUNTS_AT_ONCE) as pool:
    for line in pool.map(lambda handle: save_account(handle, window_start), to_read):
        print(line, flush=True)
