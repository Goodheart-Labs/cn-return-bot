# /// script
# requires-python = ">=3.11"
# dependencies = ["polars>=1.0"]
# ///
"""Pair the first and second misleading note on each post, and draw a sample per time gap
for the similarity judge.

A pair is (first note, second note) on one post, by two different authors, where both notes
have a status in the dump. The gap is the time from the first note's creation to the second's.
"""

from pathlib import Path

import polars as pl

DATA_DIR = Path.home() / "dev/data/goo-973"
AI_AUTHOR_IDS_FILE = Path(__file__).parents[3] / "datasets/big_eval/ai_author_ids.txt"
HELPFUL = "CURRENTLY_RATED_HELPFUL"
MS_PER_HOUR = 3_600_000
# X post ids are "snowflakes": the bits above the lowest 22 hold the creation time in
# milliseconds since this epoch.
SNOWFLAKE_EPOCH_MS = 1288834974657
SNOWFLAKE_TIME_SHIFT = 22
GAP_BUCKET_EDGES_HOURS = [1, 3, 6, 12, 24, 72]
GAP_BUCKET_LABELS = ["<1h", "1-3h", "3-6h", "6-12h", "12-24h", "1-3d", ">3d"]
SAMPLE_PER_BUCKET = 600
SAMPLE_SEED = 973


def load_notes() -> pl.DataFrame:
    return pl.read_parquet(DATA_DIR / "notes_window.parquet").filter(pl.col("currentStatus").is_not_null())


def first_two_notes_per_post(notes: pl.DataFrame) -> pl.DataFrame:
    ranked = notes.sort("createdAtMillis").with_columns(
        pl.col("createdAtMillis").rank("ordinal").over("tweetId").alias("rank_on_post")
    )
    first = ranked.filter(pl.col("rank_on_post") == 1)
    second = ranked.filter(pl.col("rank_on_post") == 2)
    columns = [
        "noteId",
        "noteAuthorParticipantId",
        "createdAtMillis",
        "summary",
        "currentStatus",
        "firstNonNMRStatus",
        "timestampMillisOfFirstNonNMRStatus",
    ]
    return first.select(["tweetId", *columns]).join(
        second.select(["tweetId", *columns]), on="tweetId", suffix="_b"
    ).rename({c: f"{c}_a" for c in columns})


def add_pair_features(pairs: pl.DataFrame, ai_authors: set[str]) -> pl.DataFrame:
    gap_hours = (pl.col("createdAtMillis_b") - pl.col("createdAtMillis_a")) / MS_PER_HOUR
    a_helpful_before_b = (
        (pl.col("firstNonNMRStatus_a") == HELPFUL)
        & (pl.col("timestampMillisOfFirstNonNMRStatus_a") <= pl.col("createdAtMillis_b"))
    ).fill_null(False)
    post_created_ms = (pl.col("tweetId").cast(pl.Int64) // (1 << SNOWFLAKE_TIME_SHIFT)) + SNOWFLAKE_EPOCH_MS
    return pairs.with_columns(
        gap_hours.alias("gap_hours"),
        ((pl.col("createdAtMillis_a") - post_created_ms) / MS_PER_HOUR).alias("post_age_at_a_hours"),
        ((pl.col("createdAtMillis_b") - post_created_ms) / MS_PER_HOUR).alias("post_age_at_b_hours"),
        gap_hours.cut(GAP_BUCKET_EDGES_HOURS, labels=GAP_BUCKET_LABELS, left_closed=True).alias("gap_bucket"),
        (pl.col("currentStatus_b") == HELPFUL).alias("b_helpful"),
        (pl.col("currentStatus_a") == HELPFUL).alias("a_helpful"),
        a_helpful_before_b.alias("a_helpful_before_b"),
        pl.col("noteAuthorParticipantId_b").is_in(list(ai_authors)).alias("b_is_ai"),
        pl.col("noteAuthorParticipantId_a").is_in(list(ai_authors)).alias("a_is_ai"),
    ).filter(pl.col("noteAuthorParticipantId_a") != pl.col("noteAuthorParticipantId_b"))


def main() -> None:
    ai_authors = {line.strip() for line in AI_AUTHOR_IDS_FILE.read_text().splitlines() if line.strip()}
    pairs = add_pair_features(first_two_notes_per_post(load_notes()), ai_authors)
    pairs.write_parquet(DATA_DIR / "pairs.parquet")
    print(
        pairs.group_by("gap_bucket")
        .agg(
            pl.len().alias("pairs"),
            pl.col("b_helpful").mean().alias("b_helpful"),
            pl.col("a_helpful").mean().alias("a_helpful"),
            pl.col("a_helpful_before_b").mean().alias("a_helpful_before_b"),
            pl.col("b_is_ai").sum().alias("b_ai"),
        )
        .sort("gap_bucket")
    )
    sample = pairs.filter(pl.int_range(pl.len()).shuffle(seed=SAMPLE_SEED).over("gap_bucket") < SAMPLE_PER_BUCKET)
    sample.write_parquet(DATA_DIR / "judge_sample.parquet")
    print(f"sample: {sample.height}")


if __name__ == "__main__":
    main()
