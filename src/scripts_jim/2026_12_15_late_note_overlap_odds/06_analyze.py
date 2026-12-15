# /// script
# requires-python = ">=3.11"
# dependencies = ["polars>=1.0"]
# ///
"""Turn the pairs and the judge's verdicts into the numbers the results page shows.
Writes results.json next to this script."""

import json
import math
from pathlib import Path

import polars as pl

DATA_DIR = Path.home() / "dev/data/goo-973"
OUT_FILE = Path(__file__).parent / "results.json"
HELPFUL = "CURRENTLY_RATED_HELPFUL"
NOT_HELPFUL = "CURRENTLY_RATED_NOT_HELPFUL"
GAP_BUCKETS = ["<1h", "1-3h", "3-6h", "6-12h", "12-24h", "1-3d", ">3d"]
LATE_BUCKETS = GAP_BUCKETS[2:]
POST_AGE_EDGES_HOURS = [3, 6, 12, 24, 48, 96]
POST_AGE_LABELS = ["<3h", "3-6h", "6-12h", "12-24h", "1-2d", "2-4d", ">4d"]
MS_PER_HOUR = 3_600_000
DUMP_LAG_HOURS = 72
WILSON_Z = 1.96
SNOWFLAKE_EPOCH_MS = 1288834974657
SNOWFLAKE_TIME_SHIFT = 22


def wilson(successes: int, total: int) -> dict:
    """The share with its 95% Wilson interval, which stays sensible for small counts."""
    if total == 0:
        return {"k": 0, "n": 0, "rate": None, "lo": None, "hi": None}
    share = successes / total
    z2 = WILSON_Z**2
    centre = (share + z2 / (2 * total)) / (1 + z2 / total)
    half = WILSON_Z * math.sqrt(share * (1 - share) / total + z2 / (4 * total**2)) / (1 + z2 / total)
    return {"k": successes, "n": total, "rate": share, "lo": max(0.0, centre - half), "hi": min(1.0, centre + half)}


def rate(frame: pl.DataFrame, column: str = "b_helpful") -> dict:
    return wilson(int(frame[column].sum()), frame.height)


def post_age_bucket(hours: pl.Expr) -> pl.Expr:
    return hours.cut(POST_AGE_EDGES_HOURS, labels=POST_AGE_LABELS, left_closed=True)


def first_note_rate_by_post_age() -> dict[str, float]:
    """The helpful rate of a post's first note, by how old the post was when it was written."""
    notes = pl.read_parquet(DATA_DIR / "notes_window.parquet").filter(pl.col("currentStatus").is_not_null())
    post_created_ms = (pl.col("tweetId").cast(pl.Int64) // (1 << SNOWFLAKE_TIME_SHIFT)) + SNOWFLAKE_EPOCH_MS
    firsts = (
        notes.sort("createdAtMillis")
        .group_by("tweetId")
        .first()
        .with_columns(post_age_bucket((pl.col("createdAtMillis") - post_created_ms) / MS_PER_HOUR).alias("age"))
    )
    table = firsts.group_by("age").agg((pl.col("currentStatus") == HELPFUL).mean().alias("rate"))
    return {row["age"]: row["rate"] for row in table.to_dicts()}


def by_gap(pairs: pl.DataFrame, judged: pl.DataFrame, first_rates: dict[str, float]) -> list[dict]:
    rows = []
    for bucket in GAP_BUCKETS:
        population = pairs.filter(pl.col("gap_bucket") == bucket)
        sample = judged.filter(pl.col("gap_bucket") == bucket)
        same = sample.filter(pl.col("verdict") == "same")
        ages = population.select(post_age_bucket(pl.col("post_age_at_b_hours")).alias("age"))["age"].to_list()
        rows.append(
            {
                "bucket": bucket,
                "population": rate(population),
                "same": rate(same),
                "different": rate(sample.filter(pl.col("verdict") == "different")),
                "same_share": wilson(same.height, sample.height),
                "first_note_same_post_age": sum(first_rates.get(a, 0) for a in ages) / len(ages),
                "a_helpful_before_b_share": float(population["a_helpful_before_b"].mean()),
                "median_post_age_at_b_hours": float(population["post_age_at_b_hours"].median()),
            }
        )
    return rows


def weighted_late_rate(pairs: pl.DataFrame, judged: pl.DataFrame, verdict: str) -> float:
    """Pooled helpful rate over the late buckets, weighting each bucket by its share of the
    population, because the sample took the same number of pairs from every bucket."""
    weights = pairs.filter(pl.col("gap_bucket").is_in(LATE_BUCKETS)).group_by("gap_bucket").len()
    total, weighted = 0, 0.0
    for row in weights.to_dicts():
        cell = judged.filter((pl.col("gap_bucket") == row["gap_bucket"]) & (pl.col("verdict") == verdict))
        if cell.height:
            weighted += row["len"] * float(cell["b_helpful"].mean())
            total += row["len"]
    return weighted / total


def late_same_slices(late_same: pl.DataFrame) -> dict:
    return {
        "a_helpful_before_b": rate(late_same.filter(pl.col("a_helpful_before_b"))),
        "a_not_helpful_before_b": rate(late_same.filter(~pl.col("a_helpful_before_b"))),
        "a_ends_helpful": rate(late_same.filter(pl.col("a_helpful"))),
        "a_never_helpful": rate(late_same.filter(~pl.col("a_helpful"))),
        "b_by_ai": rate(late_same.filter(pl.col("b_is_ai"))),
        "b_by_human": rate(late_same.filter(~pl.col("b_is_ai"))),
    }


def lookup_coverage(late_same: pl.DataFrame) -> dict:
    """How many late look-alike cases a live lookup could have seen. fxtwitter shows only the
    note that is rated helpful at that moment. The public dump shows every note, but only
    once it is about three days old."""
    shown_helpful = pl.col("a_helpful_before_b")
    in_dump = pl.col("gap_hours") >= DUMP_LAG_HOURS
    n = late_same.height
    return {
        "n": n,
        "fxtwitter": late_same.filter(shown_helpful).height / n,
        "dump": late_same.filter(in_dump).height / n,
        "either": late_same.filter(shown_helpful | in_dump).height / n,
    }


def wsdm_summary() -> dict:
    ours = pl.read_parquet(DATA_DIR / "wsdm_all.parquet")
    verdicts = pl.read_ndjson(DATA_DIR / "wsdm_verdicts.jsonl").select("tweetId", "verdict")
    ours = ours.join(verdicts, on="tweetId", how="left").with_columns(
        (pl.col("cn_status") == HELPFUL).alias("b_helpful"),
        (pl.col("cn_status") == NOT_HELPFUL).alias("b_not_helpful"),
    )
    late = pl.col("gap_hours") >= 3
    groups = {
        "all": ours,
        "no_earlier_note": ours.filter(pl.col("gap_hours").is_null()),
        "earlier_under_3h": ours.filter(pl.col("gap_hours") < 3),
        "late_same": ours.filter(late & (pl.col("verdict") == "same")),
        "late_different": ours.filter(late & (pl.col("verdict") == "different")),
    }
    return {
        name: {"helpful": rate(frame), "not_helpful": rate(frame, "b_not_helpful")} for name, frame in groups.items()
    } | {
        "would_pass_check": rate(ours.filter(~(late & (pl.col("verdict") == "same")))),
        "skip_share": rate(ours.with_columns((late & (pl.col("verdict") == "same")).fill_null(False).alias("skip")), "skip"),
    }


def main() -> None:
    pairs = pl.read_parquet(DATA_DIR / "pairs.parquet").with_columns(pl.col("gap_bucket").cast(pl.Utf8))
    verdicts = pl.read_ndjson(DATA_DIR / "judge_verdicts.jsonl").select("tweetId", "verdict")
    judged = (
        pl.read_parquet(DATA_DIR / "judge_sample.parquet")
        .with_columns(pl.col("gap_bucket").cast(pl.Utf8))
        .join(verdicts, on="tweetId")
        .filter(pl.col("verdict").is_in(["same", "different"]))
    )
    late_same = judged.filter(pl.col("gap_bucket").is_in(LATE_BUCKETS) & (pl.col("verdict") == "same"))
    results = {
        "pairs_total": pairs.height,
        "judged_total": judged.height,
        "by_gap": by_gap(pairs, judged, first_note_rate_by_post_age()),
        "late_pooled": {
            "same": weighted_late_rate(pairs, judged, "same"),
            "different": weighted_late_rate(pairs, judged, "different"),
        },
        "late_same_slices": late_same_slices(late_same),
        "lookup_coverage": lookup_coverage(late_same),
        "wsdm": wsdm_summary(),
        "judge_cost_usd": float(pl.read_ndjson(DATA_DIR / "judge_verdicts.jsonl")["cost_usd"].sum()),
    }
    OUT_FILE.write_text(json.dumps(results, indent=2))
    print(json.dumps(results, indent=2))


if __name__ == "__main__":
    main()
