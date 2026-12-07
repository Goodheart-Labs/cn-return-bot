"""Fetch what the feed note filter needs besides the feed recorder's readings (GOO-835).

The readings themselves (feed_tweet_views, feed_view_walks) were exported by
src/scripts_jim/2026_11_21_feed_views_model/export.py to ~/dev/data/goo-834/.
This script adds three things:

- `feed_history`: every post the X run saw in the feed since 2026-09-01, with
  its author and when it was first seen. It gives each author's earlier posts
  and how many of them got a helpful note.
- `feed_profiles`: for the posts of the recording window, what the X run
  stored about them when it first read them: the profile, the kind of post,
  and the note requests readers had made by then.
- `notes`: every note created since 2026-08-15 in the public Community Notes
  data of 2026-11-29, with its current status.

Run from the worktree root:
  uv run --with pandas --with pyarrow src/scripts_jim/2026_12_01_feed_note_filter/export.py history|profiles|notes
"""

import csv
import io
import sys
import zipfile
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).parents[1] / "2026_11_20_tweet_note_prefilter"))
from prod_sql import query  # noqa: E402

DATA_DIR = Path("/home/jim/dev/data/goo-835/feed")
DUMP_DIR = Path("/home/jim/dev/data/cn-public-data/2026-11-29")
HISTORY_SINCE = "2026-09-01"
WINDOW_START = "2026-11-20"
WINDOW_END = "2026-11-27"
NOTES_SINCE_MILLIS = int(pd.Timestamp("2026-08-15", tz="UTC").timestamp() * 1000)

csv.field_size_limit(sys.maxsize)


def export_history() -> None:
    weeks = pd.date_range(HISTORY_SINCE, WINDOW_END, freq="7D", tz="UTC").append(pd.DatetimeIndex([pd.Timestamp(WINDOW_END, tz="UTC")]))
    parts = []
    for start, end in zip(weeks[:-1], weeks[1:]):
        rows = query(f"select tweet_id, author_id, first_seen_at from feed_tweets where first_seen_at >= '{start.isoformat()}' and first_seen_at < '{end.isoformat()}'")
        parts.append(pd.DataFrame(rows))
        print(f"{start.date()}: {len(rows)} posts", flush=True)
    pd.concat(parts).to_parquet(DATA_DIR / "feed_history.parquet")


def export_profiles() -> None:
    rows = query(f"""
select f.tweet_id, f.posted_at, f.first_seen_at, f.author_id, f.author_followers, f.author_tweet_count, f.author_description,
  f.text, f.has_video, f.has_photo, f.media_count, f.video_duration_ms,
  f.referenced_tweets->0->>'type' as referenced_type,
  coalesce(jsonb_array_length(f.raw_tweet->'note_request_suggestions'), 0) as note_requests,
  f.raw_tweet->'note_request_suggestions' as note_request_texts,
  coalesce(jsonb_array_length(f.raw_tweet->'suggested_source_links_with_counts'), 0) as suggested_source_links,
  f.raw_tweet->>'lang' as lang,
  (select string_agg(distinct a->'domain'->>'name', '|') from jsonb_array_elements(coalesce(f.raw_tweet->'context_annotations', '[]'::jsonb)) a) as context_domains
from feed_tweets f where f.tweet_id in (select distinct tweet_id::text from feed_tweet_views)
""")
    pd.DataFrame(rows).to_parquet(DATA_DIR / "feed_profiles.parquet")
    print(f"{len(rows)} profiles")


def read_zipped_tsv(path: Path, columns: list[str]) -> pd.DataFrame:
    archive = zipfile.ZipFile(path)
    raw = archive.open(archive.namelist()[0])
    return pd.read_csv(io.TextIOWrapper(raw, encoding="utf-8"), sep="\t", usecols=columns, dtype=str, quoting=csv.QUOTE_NONE, engine="c", on_bad_lines="skip")


def export_notes() -> None:
    parts = []
    for path in sorted(DUMP_DIR.glob("notes-*.zip")):
        notes = read_zipped_tsv(path, ["noteId", "createdAtMillis", "tweetId", "classification"])
        parts.append(notes[pd.to_numeric(notes["createdAtMillis"], errors="coerce") >= NOTES_SINCE_MILLIS])
    status = read_zipped_tsv(DUMP_DIR / "noteStatusHistory-00000.zip", ["noteId", "currentStatus"])
    notes = pd.concat(parts).merge(status, on="noteId", how="left")
    notes.to_parquet(DATA_DIR / "notes.parquet")
    print(f"{len(notes)} notes on {notes['tweetId'].nunique()} posts")


DATA_DIR.mkdir(parents=True, exist_ok=True)
{"history": export_history, "profiles": export_profiles, "notes": export_notes}[sys.argv[1]]()
