# /// script
# requires-python = ">=3.11"
# dependencies = ["polars>=1.0", "requests", "python-dotenv"]
# ///
"""The WSDM account's own notes: their helpful rate (the bar a skipped note is compared
with), and for each note the other notes that were already on its post when we submitted."""

import os
from datetime import datetime
from pathlib import Path

import polars as pl
import requests
from dotenv import load_dotenv

REPO_ROOT = Path(__file__).parents[3]
DATA_DIR = Path.home() / "dev/data/goo-973"
PAGE_SIZE = 1000
NOTE_DUMP = DATA_DIR / "dump/notes-00000.tsv"
NOTE_DUMP_TAIL = DATA_DIR / "dump/notes-00001.tsv"


def fetch_wsdm_notes() -> pl.DataFrame:
    load_dotenv(REPO_ROOT / ".env")
    base = os.environ["SUPABASE_URL"] + "/rest/v1/notes"
    key = os.environ["SUPABASE_SERVICE_KEY"]
    headers = {"apikey": key, "Authorization": f"Bearer {key}"}
    rows: list[dict] = []
    while True:
        params = {
            "select": "note_id,tweet_id,cn_status,submitted_at,note_text",
            "x_account": "eq.wsdm",
            "order": "note_id",
            "limit": PAGE_SIZE,
            "offset": len(rows),
        }
        page = requests.get(base, headers=headers, params=params, timeout=60).json()
        rows += page
        if len(page) < PAGE_SIZE:
            return pl.DataFrame(rows)


def other_notes_on(tweet_ids: list[str]) -> pl.DataFrame:
    frames = [
        pl.scan_csv(path, separator="\t", quote_char=None, truncate_ragged_lines=True, infer_schema=False)
        .select("noteId", "noteAuthorParticipantId", "createdAtMillis", "tweetId", "classification", "summary")
        .filter(pl.col("tweetId").is_in(tweet_ids))
        for path in (NOTE_DUMP, NOTE_DUMP_TAIL)
    ]
    return pl.concat(frames).collect().with_columns(pl.col("createdAtMillis").cast(pl.Int64))


def main() -> None:
    ours = fetch_wsdm_notes().with_columns(
        pl.col("submitted_at").str.to_datetime(time_zone="UTC").alias("submitted")
    )
    ours.write_parquet(DATA_DIR / "wsdm_notes.parquet")
    print(ours.group_by("cn_status").len().sort("len"))
    others = other_notes_on(ours["tweet_id"].to_list()).filter(~pl.col("noteId").is_in(ours["note_id"].to_list()))
    others.write_parquet(DATA_DIR / "wsdm_other_notes.parquet")
    print(f"other notes on our posts: {others.height}, dump newest: {datetime.fromtimestamp(others['createdAtMillis'].max() / 1000)}")


if __name__ == "__main__":
    main()
