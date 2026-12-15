# /// script
# requires-python = ">=3.11"
# dependencies = ["polars>=1.0"]
# ///
"""Extract the misleading-classified notes of a time window, with their status, from the
public Community Notes dump. Writes one parquet file that the later steps read."""

import sys
import zipfile
from datetime import datetime, timezone
from pathlib import Path

import polars as pl

DUMP_DIR = Path.home() / "dev/data/cn-public-data/2026-12-11"
OUT_DIR = Path.home() / "dev/data/goo-973"
WINDOW_START = datetime(2026, 3, 1, tzinfo=timezone.utc)
# The dump of 2026-12-11 holds notes up to about 2026-12-08. A note needs time to collect
# ratings, so the newest notes we judge are two weeks older than that.
WINDOW_END = datetime(2026, 11, 24, tzinfo=timezone.utc)
NOTE_COLUMNS = ["noteId", "noteAuthorParticipantId", "createdAtMillis", "tweetId", "classification", "summary"]
STATUS_COLUMNS = [
    "noteId",
    "currentStatus",
    "firstNonNMRStatus",
    "timestampMillisOfFirstNonNMRStatus",
    "timestampMillisOfCurrentStatus",
    "mostRecentNonNMRStatus",
]


def millis(moment: datetime) -> int:
    return int(moment.timestamp() * 1000)


def read_tsv_from_zip(zip_path: Path, columns: list[str]) -> pl.DataFrame:
    """Unzip once into the output folder, then read only the needed columns lazily."""
    with zipfile.ZipFile(zip_path) as archive:
        inner_name = archive.namelist()[0]
        tsv_path = OUT_DIR / "dump" / inner_name
        if not tsv_path.exists():
            archive.extract(inner_name, OUT_DIR / "dump")
    return pl.scan_csv(
        tsv_path,
        separator="\t",
        schema_overrides={c: pl.Utf8 for c in columns},
        quote_char=None,
        truncate_ragged_lines=True,
        infer_schema=False,
    ).select(columns)


def main() -> None:
    note_parts = [read_tsv_from_zip(p, NOTE_COLUMNS) for p in sorted(DUMP_DIR.glob("notes-*.zip"))]
    notes = (
        pl.concat(note_parts)
        .with_columns(pl.col("createdAtMillis").cast(pl.Int64, strict=False))
        .filter(
            (pl.col("classification") == "MISINFORMED_OR_POTENTIALLY_MISLEADING")
            & (pl.col("createdAtMillis") >= millis(WINDOW_START))
            & (pl.col("createdAtMillis") < millis(WINDOW_END))
        )
        .collect()
    )
    print(f"notes in window: {notes.height}", file=sys.stderr)
    statuses = read_tsv_from_zip(DUMP_DIR / "noteStatusHistory-00000.zip", STATUS_COLUMNS).with_columns(
        pl.col("timestampMillisOfFirstNonNMRStatus").cast(pl.Int64, strict=False),
        pl.col("timestampMillisOfCurrentStatus").cast(pl.Int64, strict=False),
    ).collect()
    joined = notes.join(statuses, on="noteId", how="left")
    joined.write_parquet(OUT_DIR / "notes_window.parquet")
    print(joined.group_by("currentStatus").len().sort("len"), file=sys.stderr)


if __name__ == "__main__":
    main()
