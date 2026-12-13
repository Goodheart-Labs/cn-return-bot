"""Lists the saved accounts that are probably not the account we meant.

    python3 src/scripts_jim/2026_12_02_political_tiktok_channels/review.py [--drop]

Many handles in accounts.json started as guesses. A wrong guess often lands on
an empty or tiny account that someone else registered under the famous name.
This prints every account that could not be read, has no video in the window,
or is small and not verified by TikTok. With --drop it removes them from
accounts.json, so that the list holds only accounts worth ranking.
"""

import json
import sys
from pathlib import Path

FOLDER = Path(__file__).parent
DATA_FOLDER = Path.home() / "dev/data/goo-904/accounts"
# Below this many followers an account that TikTok has not verified is treated as a wrong guess.
MIN_FOLLOWERS_UNVERIFIED = 50_000


def reason_to_drop(saved: dict | None) -> str | None:
    if saved is None:
        return None
    if saved.get("may_work_later"):
        return None
    if "error" in saved:
        return saved["error"][:90]
    if not saved["verified"] and saved["followers"] < MIN_FOLLOWERS_UNVERIFIED:
        return f"not verified and only {saved['followers']:,} followers ({saved['name']})"
    if not saved["recent_videos"]:
        return f"no video in the window ({saved['name']}, {saved['followers']:,} followers)"
    return None


accounts = json.loads((FOLDER / "accounts.json").read_text())
kept, dropped, unread, retry = [], [], [], []
for account in accounts:
    path = DATA_FOLDER / f"{account['handle'].lower()}.json"
    saved = json.loads(path.read_text()) if path.exists() else None
    reason = reason_to_drop(saved)
    if saved is None:
        unread.append(account["handle"])
    elif saved.get("may_work_later"):
        retry.append(f"{account['handle']}: {saved['error'][:90]}")
    if reason:
        dropped.append(f"{account['handle']}: {reason}")
    else:
        kept.append(account)

print(f"{len(kept)} kept, {len(dropped)} to drop, {len(unread)} not read yet, {len(retry)} failed in a way that may work later")
for line in dropped + [f"RETRY {line}" for line in retry]:
    print(" ", line)
if "--drop" in sys.argv:
    (FOLDER / "accounts.json").write_text("[\n" + ",\n".join("  " + json.dumps(account, ensure_ascii=False) for account in kept) + "\n]\n")
    print(f"accounts.json now holds {len(kept)} accounts")
