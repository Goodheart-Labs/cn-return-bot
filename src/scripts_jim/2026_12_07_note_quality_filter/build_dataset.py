"""Build the labelled notes for the note quality filter (GOO-912).

Population: our X notes with a settled status, either "Currently rated helpful"
or "Currently rated not helpful", that were written by a Claude. A note counts
as written by a Claude when one of these holds for the pipeline run that wrote it:
  - the bot is `claude-code`, the Claude Code note writer;
  - the bot is `sonnet55-agent`, whose single agent is Sonnet 5.5 doing the research;
  - the bot is `simple-bot`, its search arm is a Claude Sonnet, Opus or Fable,
    and that model really did the research. Since 2026-11-04 the cascading
    search lets a cheap model research first. When the cheap model was sure
    enough on its own, the decision is `note` and Claude never searched, so
    such a note is left out. A run from before the cascade has no decision.
Jim dropped the rule that reasoning must have been switched on (2026-12-07),
because only about 140 notes met it.

We keep the newest 400 of these by submission time and split them at random
into train, validation and test, 60, 20 and 20 percent. The split is
stratified: each of the three parts has the same share of not-helpful notes.

Run from the worktree root:
  uv run src/scripts_jim/2026_12_07_note_quality_filter/build_dataset.py
"""

import csv
import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parents[1] / "2026_11_20_tweet_note_prefilter"))
from prod_sql import query  # noqa: E402

HERE = Path(__file__).resolve().parent
SPLIT_FILE = HERE / "split.csv"
NEWEST_NOTES = 400
SPLIT_SHARES = {"train": 0.6, "val": 0.2, "test": 0.2}
SEED = 912

ELIGIBLE_NOTES_SQL = """
with runs as (
  select n.note_id, n.tweet_id, n.x_account, n.cn_status, n.submitted_at,
    pr.id as run_id, pr.bot_name,
    pr.ab_test_picks ->> 'simple_bot_search' as search_arm,
    pr.logs -> 'cascade' ->> 'decision' as cascade_decision
  from notes n
  join lateral (
    select * from pipeline_runs p where p.note_id = n.note_id order by p.created_at desc limit 1
  ) pr on true
  where n.cn_status in ('CURRENTLY_RATED_HELPFUL', 'CURRENTLY_RATED_NOT_HELPFUL')
    and n.submitted_at is not null
)
select * from runs
where bot_name in ('claude-code', 'sonnet55-agent')
   or (bot_name = 'simple-bot'
       and search_arm ~ '^(sonnet|opus|fable)'
       and coalesce(cascade_decision, 'escalate') = 'escalate')
order by submitted_at desc
limit {limit}
"""


def stratified_split(notes: list[dict]) -> list[dict]:
    """Shuffle each label's notes and cut them at the split shares, so each part keeps the label ratio."""
    rng = random.Random(SEED)
    rows = []
    for label in ("helpful", "not_helpful"):
        group = [note for note in notes if note["label"] == label]
        rng.shuffle(group)
        train_end = round(len(group) * SPLIT_SHARES["train"])
        val_end = train_end + round(len(group) * SPLIT_SHARES["val"])
        for index, note in enumerate(group):
            split = "train" if index < train_end else "val" if index < val_end else "test"
            rows.append({**note, "split": split})
    return sorted(rows, key=lambda row: row["submitted_at"], reverse=True)


def main() -> None:
    notes = query(ELIGIBLE_NOTES_SQL.format(limit=NEWEST_NOTES))
    for note in notes:
        note["label"] = "helpful" if note.pop("cn_status") == "CURRENTLY_RATED_HELPFUL" else "not_helpful"
    rows = stratified_split(notes)

    with SPLIT_FILE.open("w", newline="") as file:
        writer = csv.DictWriter(file, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)

    print(f"{len(rows)} notes, submitted {rows[-1]['submitted_at']} to {rows[0]['submitted_at']}")
    for split in SPLIT_SHARES:
        part = [row for row in rows if row["split"] == split]
        not_helpful = sum(row["label"] == "not_helpful" for row in part)
        print(f"{split}: {len(part)} notes, {not_helpful} not helpful ({not_helpful / len(part):.0%})")


if __name__ == "__main__":
    main()
