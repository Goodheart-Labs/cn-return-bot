"""For every note Nathan posted on X, lists the replies the creator the note is
about wrote anywhere in the post's thread. X's API and Grok were both out of
credits on 2026-12-03, so this reads the threads through the free fxtwitter
mirror (api.fxtwitter.com/2/conversation/<id>). It follows nested replies and
every page of each thread. Reads posted.json from posted_notes.sql, writes
author_replies.json.
    uv run src/scripts_jim/2026_12_03_author_replies/crawl_threads.py
"""

import json
import time
import urllib.error
import urllib.request
from pathlib import Path

DIR = Path(__file__).parent
MIRROR = "https://api.fxtwitter.com/2/conversation"
SECONDS_BETWEEN_REQUESTS = 0.5
MAX_PAGES_PER_THREAD = 20


def fetch_conversation(post_id: str, cursor: str | None) -> dict:
    url = f"{MIRROR}/{post_id}" + (f"?cursor={urllib.request.quote(cursor)}" if cursor else "")
    time.sleep(SECONDS_BETWEEN_REQUESTS)
    request = urllib.request.Request(url, headers={"User-Agent": "curl/8"})
    try:
        return json.load(urllib.request.urlopen(request, timeout=60))
    except urllib.error.HTTPError as error:
        return {"code": error.code}


def all_replies(root_id: str) -> tuple[list[dict], int]:
    """Every post under root_id, walking each reply that has replies of its own."""
    seen: dict[str, dict] = {}
    to_visit = [root_id]
    root_code = 0
    while to_visit:
        post_id = to_visit.pop()
        cursor = None
        for _ in range(MAX_PAGES_PER_THREAD):
            page = fetch_conversation(post_id, cursor)
            if post_id == root_id and cursor is None:
                root_code = page.get("code", 0)
            new = [reply for reply in page.get("replies") or [] if reply["id"] not in seen]
            for reply in new:
                seen[reply["id"]] = reply
                if (reply.get("replies") or 0) > 0:
                    to_visit.append(reply["id"])
            cursor = (page.get("cursor") or {}).get("bottom")
            if not new or not cursor:
                break
    return list(seen.values()), root_code


notes = json.loads((DIR / "posted.json").read_text())
results = []
for note in notes:
    post_id = note["tweet_url"].split("/status/")[1]
    replies, code = all_replies(post_id)
    handle = note["x_handle"].lower()
    by_author = [reply for reply in replies if reply["author"]["screen_name"].lower() == handle]
    results.append({
        **note,
        "mirror_code": code,
        "replies_seen": len(replies),
        "repliers": sorted({reply["author"]["screen_name"] for reply in replies}),
        "author_replies": [{
            "url": reply["url"],
            "created_at": reply.get("created_at"),
            "replying_to_status": reply.get("replying_to_status") or (reply.get("replying_to") or {}).get("status"),
            "text": reply.get("text"),
        } for reply in by_author],
    })
    print(f"{post_id} @{note['x_handle']} code={code} replies={len(replies)} by_author={len(by_author)} repliers={results[-1]['repliers']}", flush=True)

(DIR / "author_replies.json").write_text(json.dumps(results, indent=1, ensure_ascii=False))
