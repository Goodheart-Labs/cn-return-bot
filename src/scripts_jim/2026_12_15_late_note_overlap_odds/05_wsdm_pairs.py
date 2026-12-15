# /// script
# requires-python = ">=3.11"
# dependencies = ["polars>=1.0"]
# ///
"""Pair each WSDM note with the oldest misleading note another author had already written on
its post when we submitted. Only notes submitted before the dump ends can be paired."""

from datetime import datetime, timezone
from pathlib import Path

import polars as pl

DATA_DIR = Path.home() / "dev/data/goo-973"
# The newest note in the dump of 2026-12-11 is from 2026-12-09 04:51 UTC.
DUMP_COVERS_UNTIL = datetime(2026, 12, 9, tzinfo=timezone.utc)
MS_PER_HOUR = 3_600_000


def main() -> None:
    ours = pl.read_parquet(DATA_DIR / "wsdm_notes.parquet").filter(pl.col("submitted") < DUMP_COVERS_UNTIL)
    others = pl.read_parquet(DATA_DIR / "wsdm_other_notes.parquet").filter(
        pl.col("classification") == "MISINFORMED_OR_POTENTIALLY_MISLEADING"
    )
    earlier = (
        ours.join(others, left_on="tweet_id", right_on="tweetId")
        .with_columns(
            ((pl.col("submitted").dt.epoch("ms") - pl.col("createdAtMillis")) / MS_PER_HOUR).alias("gap_hours")
        )
        .filter(pl.col("gap_hours") > 0)
        .sort("gap_hours", descending=True)
        .group_by("note_id")
        .first()
    )
    pairs = ours.join(earlier.select("note_id", "noteId", "summary", "gap_hours"), on="note_id", how="left").select(
        pl.col("tweet_id").alias("tweetId"),
        "note_id",
        "cn_status",
        "submitted",
        "gap_hours",
        pl.col("summary").alias("summary_a"),
        pl.col("note_text").alias("summary_b"),
    )
    pairs.write_parquet(DATA_DIR / "wsdm_all.parquet")
    pairs.filter(pl.col("summary_a").is_not_null()).write_parquet(DATA_DIR / "wsdm_sample.parquet")
    print(f"our notes: {pairs.height}, with an earlier note: {pairs['summary_a'].is_not_null().sum()}")


if __name__ == "__main__":
    main()
