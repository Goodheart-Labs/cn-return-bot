"""How well the scores our pipeline records predict the crowd's rating (GOO-924).

Before a note is submitted, X's evaluate_note endpoint returns a
claim_opinion_score for it, which pipeline_scores keeps with the score type
"evaluation" for the run that wrote the note. The same table keeps our own
gates' scores (materiality, the note rater, the source check). For the
training and validation notes this script reads every score type from prod,
X's first, and prints for each its AUC (the chance that a random helpful note scores higher than a
random unhelpful one), and for a range of thresholds the share of helpful and
unhelpful notes at or above it and their difference J, the same measure
evaluate.py gives the judges. It never reads the test notes.

  python3 src/scripts_jim/2026_12_07_note_quality_filter/evaluate_x_score.py
"""

import csv
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parents[1] / "2026_11_20_tweet_note_prefilter"))
from prod_sql import query  # noqa: E402

HERE = Path(__file__).resolve().parent
SPLITS = ["train", "val"]
THRESHOLD_QUANTILES = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9]


X_SCORE_TYPE = "evaluation"


def fetch_scores(run_notes: dict[str, str]) -> dict[str, dict[str, float]]:
    """Each score type's latest value per note, from the runs that wrote the notes."""
    id_list = ", ".join(f"'{run_id}'" for run_id in run_notes)
    rows = query(f"""
      select distinct on (pipeline_run_id, score_type) pipeline_run_id, score_type, score_value
      from pipeline_scores
      where pipeline_run_id in ({id_list}) and score_value is not null
      order by pipeline_run_id, score_type, created_at desc""")
    scores: dict[str, dict[str, float]] = {}
    for row in rows:
        scores.setdefault(row["score_type"], {})[run_notes[row["pipeline_run_id"]]] = float(row["score_value"])
    return scores


def auc(helpful: list[float], unhelpful: list[float]) -> float:
    wins = sum((h > u) + 0.5 * (h == u) for h in helpful for u in unhelpful)
    return wins / (len(helpful) * len(unhelpful))


def report(name: str, helpful: list[float], unhelpful: list[float], thresholds: list[float]) -> None:
    print(f"\n{name}: {len(helpful)} helpful, {len(unhelpful)} unhelpful notes with a score, AUC {auc(helpful, unhelpful):.2f}")
    print(f"{'threshold':>10}{'pass helpful':>14}{'pass unhelpful':>16}{'J':>7}")
    for threshold in thresholds:
        helpful_share = sum(score >= threshold for score in helpful) / len(helpful)
        unhelpful_share = sum(score >= threshold for score in unhelpful) / len(unhelpful)
        print(f"{threshold:>10.3f}{helpful_share:>14.0%}{unhelpful_share:>16.0%}{helpful_share - unhelpful_share:>7.2f}")


def evaluate_score_type(score_type: str, scores: dict[str, float], rows: list[dict]) -> None:
    print(f"\n## {score_type}: {len(scores)} of {len(rows)} training and validation notes have this score")
    training_scores = sorted(scores[row["note_id"]] for row in rows if row["split"] == "train" and row["note_id"] in scores)
    # The thresholds are quantiles of the training scores, so validation only checks them.
    # Scores that take few values give repeated quantiles, which are listed once.
    thresholds = sorted({training_scores[int(q * len(training_scores))] for q in THRESHOLD_QUANTILES})
    for split in SPLITS:
        by_label = {
            label: [scores[row["note_id"]] for row in rows if row["split"] == split and row["label"] == label and row["note_id"] in scores]
            for label in ("helpful", "not_helpful")
        }
        report(split, by_label["helpful"], by_label["not_helpful"], thresholds)


def main() -> None:
    with (HERE / "split.csv").open() as file:
        rows = [row for row in csv.DictReader(file) if row["split"] in SPLITS]
    scores = fetch_scores({row["run_id"]: row["note_id"] for row in rows})
    for score_type in sorted(scores, key=lambda name: (name != X_SCORE_TYPE, name)):
        evaluate_score_type(score_type, scores[score_type], rows)


if __name__ == "__main__":
    main()
