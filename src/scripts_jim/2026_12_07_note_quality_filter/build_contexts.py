"""Write one context file per rated note of the training split (GOO-912).

Each file gives a reader who has never seen the post everything we know about
it: the post as we stored it, our note, how raters voted on the note with the
reason tags they ticked (from X's public data), and the other writers' notes on
the same post with their classification and status. An Opus subagent reads one file and explains
why raters found the note unhelpful, or why the note judge rejected a note
raters found helpful (explain_judge_misses.py).

Run from the worktree root after build_dataset.py:
  uv run src/scripts_jim/2026_12_07_note_quality_filter/build_contexts.py --label not_helpful
  uv run src/scripts_jim/2026_12_07_note_quality_filter/build_contexts.py --label helpful
"""

import argparse
import csv
import io
import json
import sys
import zipfile
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parents[1] / "2026_11_20_tweet_note_prefilter"))
from prod_sql import query  # noqa: E402

csv.field_size_limit(sys.maxsize)

HERE = Path(__file__).resolve().parent
CONTEXT_DIR = Path.home() / "dev/data/goo-912/contexts"
DUMP_DATE = "2026-12-06"
LABEL_NAMES = {"helpful": "Helpful", "not_helpful": "Not Helpful"}
DUMP_DIR = Path.home() / "dev/data/cn-public-data" / DUMP_DATE


def sql_list(values: list[str]) -> str:
    return ", ".join(f"'{value}'" for value in values)


def fetch_details(note_ids: list[str]) -> dict[str, dict]:
    rows = query(f"""
      select n.note_id, n.tweet_id, n.note_text, n.submitted_at, n.cn_status,
        t.author_handle, t.author_name, t.author_description, t.author_followers,
        t.text as post_text, t.posted_at, t.impressions, t.media, t.referenced_tweets, t.referenced_tweet_data,
        d.helpful_count, d.somewhat_helpful_count, d.not_helpful_count,
        d.helpful_tag_counts, d.not_helpful_tag_counts, d.dump_date
      from notes n
      left join tweets t using (tweet_id)
      left join note_ratings_from_public_dump d using (note_id)
      where n.note_id in ({sql_list(note_ids)})""")
    return {row["note_id"]: row for row in rows}


def read_dump(name: str):
    """Yield each row of a zipped TSV file of X's public data as a dict."""
    for zip_path in sorted(DUMP_DIR.glob(f"{name}-*.zip")):
        with zipfile.ZipFile(zip_path) as archive, archive.open(archive.namelist()[0]) as raw:
            yield from csv.DictReader(io.TextIOWrapper(raw, encoding="utf-8"), delimiter="\t", quoting=csv.QUOTE_NONE)


def fetch_other_notes(tweet_ids: set[str], our_note_ids: set[str]) -> dict[str, list[dict]]:
    """Every other note on each post in X's public data, with its classification and current status."""
    others = [
        row for row in read_dump("notes")
        if row["tweetId"] in tweet_ids and row["noteId"] not in our_note_ids
    ]
    wanted = {row["noteId"] for row in others}
    statuses = {row["noteId"]: row["currentStatus"] for row in read_dump("noteStatusHistory") if row["noteId"] in wanted}
    by_tweet: dict[str, list[dict]] = {}
    for row in others:
        by_tweet.setdefault(row["tweetId"], []).append({
            "created_at": datetime.fromtimestamp(int(row["createdAtMillis"]) / 1000, timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
            "classification": row["classification"],
            "status": statuses.get(row["noteId"], "unknown"),
            "text": row["summary"],
        })
    return by_tweet


def media_lines(media: list[dict] | None) -> list[str]:
    lines = []
    for item in media or []:
        url = item.get("url") or item.get("preview_image_url") or ""
        lines.append(f"- {item.get('type', 'media')}: {url}".rstrip(": "))
    return lines


def render_post(detail: dict) -> list[str]:
    author = f"{detail['author_name'] or ''} (@{detail['author_handle']})" if detail["author_handle"] else "(author not stored)"
    lines = [
        "## The post",
        "",
        f"- Link: https://x.com/i/status/{detail['tweet_id']}",
        f"- Full post with images and the current Community Note, readable without a login: https://api.fxtwitter.com/status/{detail['tweet_id']}",
        f"- Author: {author}, {detail['author_followers'] or 'unknown'} followers",
        f"- Author bio: {detail['author_description'] or '(not stored)'}",
        f"- Posted: {detail['posted_at']}",
        "",
        "Text:",
        "",
        "> " + (detail["post_text"] or "(text not stored, open the link)").replace("\n", "\n> "),
    ]
    media = media_lines(detail["media"])
    if media:
        lines += ["", "Media attached to the post:", *media]
    referenced = detail["referenced_tweet_data"]
    if referenced:
        kinds = ", ".join(ref["type"] for ref in detail["referenced_tweets"] or [])
        lines += [
            "",
            f"The post refers to another post ({kinds or 'referenced'}), https://x.com/i/status/{referenced.get('id')}:",
            "",
            "> " + (referenced.get("text") or "").replace("\n", "\n> "),
        ]
        lines += media_lines(referenced.get("media"))
    return lines


def render_ratings(detail: dict) -> list[str]:
    if detail["helpful_count"] is None:
        return ["## How raters voted", "", "X's public data has no ratings for this note yet."]

    def tags(counts: dict | None) -> str:
        ordered = sorted((counts or {}).items(), key=lambda item: -item[1])
        return ", ".join(f"{name} {count}" for name, count in ordered) or "(none)"

    return [
        "## How raters voted",
        "",
        f"From X's public data of {detail['dump_date']}. Raters answer Helpful, Somewhat helpful or Not helpful, and may tick reason tags.",
        "",
        f"- Helpful {detail['helpful_count']}, Somewhat helpful {detail['somewhat_helpful_count']}, Not helpful {detail['not_helpful_count']}",
        f"- Tags ticked with Not helpful: {tags(detail['not_helpful_tag_counts'])}",
        f"- Tags ticked with Helpful: {tags(detail['helpful_tag_counts'])}",
    ]


def render_other_notes(others: list[dict]) -> list[str]:
    lines = ["## Other writers' notes on the same post", "", f"From X's public data of {DUMP_DATE}, which holds notes written until about two days before.", ""]
    if not others:
        return lines + ["It lists no other notes on this post."]
    for other in sorted(others, key=lambda row: row["created_at"]):
        lines += [f"### {other['status']}, {other['classification']}, written {other['created_at']}", "", "> " + other["text"].replace("\n", "\n> "), ""]
    return lines


def render(detail: dict, split_row: dict, others: list[dict]) -> str:
    lines = [
        f"# Note {detail['note_id']}, rated {LABEL_NAMES[split_row['label']]}",
        "",
        *render_post(detail),
        "",
        "## Our note",
        "",
        f"Written by our bot `{split_row['bot_name']}`, submitted {detail['submitted_at']}. X now rates it {detail['cn_status']}.",
        "",
        "> " + detail["note_text"].replace("\n", "\n> "),
        "",
        *render_ratings(detail),
        "",
        *render_other_notes(others),
    ]
    return "\n".join(lines) + "\n"


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--label", choices=list(LABEL_NAMES), required=True)
    args = parser.parse_args()
    with (HERE / "split.csv").open() as file:
        targets = [row for row in csv.DictReader(file) if row["split"] == "train" and row["label"] == args.label]
    details = fetch_details([row["note_id"] for row in targets])
    tweet_ids = {row["tweet_id"] for row in targets}
    our_note_ids = {row["note_id"] for row in query(f"select note_id from notes where tweet_id in ({sql_list(list(tweet_ids))})")}
    others = fetch_other_notes(tweet_ids, our_note_ids)
    CONTEXT_DIR.mkdir(parents=True, exist_ok=True)
    for row in targets:
        detail = details[row["note_id"]]
        for key in ("media", "referenced_tweets", "referenced_tweet_data", "helpful_tag_counts", "not_helpful_tag_counts"):
            if isinstance(detail[key], str):
                detail[key] = json.loads(detail[key])
        (CONTEXT_DIR / f"{row['note_id']}.md").write_text(render(detail, row, others.get(row["tweet_id"], [])))
    print(f"Wrote {len(targets)} context files to {CONTEXT_DIR}")


if __name__ == "__main__":
    main()
