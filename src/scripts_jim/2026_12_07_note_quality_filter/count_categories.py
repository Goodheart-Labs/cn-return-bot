"""Count the failure categories of the not-helpful training notes (GOO-912).

labels.csv holds one row per note: the main reason (`primary`) and any further
reasons (`secondary`, separated by semicolons). Claude assigned them after
reading every explanation in ~/dev/data/goo-912/explanations/.

  uv run src/scripts_jim/2026_12_07_note_quality_filter/count_categories.py
"""

import csv
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent


def main() -> None:
    with (HERE / "labels.csv").open() as file:
        rows = list(csv.DictReader(file))
    with (HERE / "split.csv").open() as file:
        bots = {row["note_id"]: row["bot_name"] for row in csv.DictReader(file)}

    primary = Counter(row["primary"] for row in rows)
    any_reason = Counter(
        label for row in rows for label in {row["primary"], *filter(None, row["secondary"].split(";"))}
    )
    print(f"{len(rows)} notes\n")
    print("| category | main reason | any reason |")
    print("|---|---|---|")
    for category, _ in any_reason.most_common():
        print(f"| {category} | {primary[category]} ({primary[category] / len(rows):.0%}) | {any_reason[category]} ({any_reason[category] / len(rows):.0%}) |")

    print("\nMain reason by bot:")
    for bot in sorted({bots[row["note_id"]] for row in rows}):
        print(bot, dict(Counter(row["primary"] for row in rows if bots[row["note_id"]] == bot)))


if __name__ == "__main__":
    main()
