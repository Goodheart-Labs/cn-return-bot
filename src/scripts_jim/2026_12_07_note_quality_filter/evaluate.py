"""Score judge runs against the crowd's ratings (GOO-924).

The judge passes a note when it decides to submit it as it is. A rewrite or
no_note keeps that note from X, so both count as a rejection. For each run the
script prints, over the notes of the chosen split or note list that the run
judged:

- pass helpful: the share of helpful notes it passes,
- pass unhelpful: the share of unhelpful notes it passes,
- J: the first minus the second (Youden's J). A judge that passes every note,
  or none, scores 0, and a perfect one 1. This is the number we climb.
- precision: the share of passed notes that are helpful.
- AUC: for a run whose judge also gives p_helpful, its probability that the
  crowd rates the note helpful, the chance that a random helpful note gets a
  higher probability than a random unhelpful one (averaged over samples).

Each note counts once: with several samples, its pass share is the share of
its samples that passed. With two runs, it also prints the difference in J
with a 90% interval from 2,000 bootstrap resamples of the notes both runs
judged.

  python3 src/scripts_jim/2026_12_07_note_quality_filter/evaluate.py v2 v3 --split val
  python3 src/scripts_jim/2026_12_07_note_quality_filter/evaluate.py v3 --notes notes.txt
"""

import argparse
import csv
import json
import random
from pathlib import Path

HERE = Path(__file__).resolve().parent
JUDGE_DIR = HERE / "data" / "judge"
BOOTSTRAP_ROUNDS = 2000
INTERVAL = (0.05, 0.95)
# The test split is scored only for the checkpoints Jim chose to run on it,
# never while a prompt is still being changed.
EVALUATED_SPLITS = ["train", "val", "test"]


def pass_shares(run: str) -> dict[str, float]:
    """Each judged note's share of samples that decided submit."""
    decisions: dict[str, list[bool]] = {}
    for path in (JUDGE_DIR / run).glob("*.json"):
        note_id = path.name.split(".")[0]
        decisions.setdefault(note_id, []).append(json.loads(path.read_text())["decision"] == "submit")
    return {note_id: sum(passed) / len(passed) for note_id, passed in decisions.items()}


def mean_probabilities(run: str) -> dict[str, float]:
    """Each judged note's mean p_helpful over its samples, for runs that give it."""
    values: dict[str, list[float]] = {}
    for path in (JUDGE_DIR / run).glob("*.json"):
        answer = json.loads(path.read_text())
        if "p_helpful" in answer:
            values.setdefault(path.name.split(".")[0], []).append(answer["p_helpful"])
    return {note_id: sum(v) / len(v) for note_id, v in values.items()}


def auc(values: dict[str, float], labels: dict[str, str], note_ids: list[str]) -> float:
    helpful = [values[n] for n in note_ids if labels[n] == "helpful" and n in values]
    unhelpful = [values[n] for n in note_ids if labels[n] == "not_helpful" and n in values]
    if len(helpful) + len(unhelpful) < len(note_ids) or not helpful or not unhelpful:
        return float("nan")
    wins = sum((h > u) + 0.5 * (h == u) for h in helpful for u in unhelpful)
    return wins / (len(helpful) * len(unhelpful))


def sample_counts(run: str) -> dict[str, int]:
    counts: dict[str, int] = {}
    for path in (JUDGE_DIR / run).glob("*.json"):
        counts[path.name.split(".")[0]] = counts.get(path.name.split(".")[0], 0) + 1
    return counts


def scores(shares: dict[str, float], labels: dict[str, str], note_ids: list[str]) -> dict[str, float]:
    helpful = [shares[n] for n in note_ids if labels[n] == "helpful"]
    unhelpful = [shares[n] for n in note_ids if labels[n] == "not_helpful"]
    tpr = sum(helpful) / len(helpful) if helpful else float("nan")
    fpr = sum(unhelpful) / len(unhelpful) if unhelpful else float("nan")
    passed = sum(helpful) + sum(unhelpful)
    return {"helpful": len(helpful), "unhelpful": len(unhelpful), "tpr": tpr, "fpr": fpr, "j": tpr - fpr,
            "precision": sum(helpful) / passed if passed else float("nan")}


def bootstrap_difference(a: dict[str, float], b: dict[str, float], labels: dict[str, str], note_ids: list[str]) -> tuple[float, float]:
    rng = random.Random(0)
    helpful = [n for n in note_ids if labels[n] == "helpful"]
    unhelpful = [n for n in note_ids if labels[n] == "not_helpful"]
    differences = []
    for _ in range(BOOTSTRAP_ROUNDS):
        drawn = rng.choices(helpful, k=len(helpful)) + rng.choices(unhelpful, k=len(unhelpful))
        differences.append(scores(b, labels, drawn)["j"] - scores(a, labels, drawn)["j"])
    differences.sort()
    return differences[int(INTERVAL[0] * BOOTSTRAP_ROUNDS)], differences[int(INTERVAL[1] * BOOTSTRAP_ROUNDS)]


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("runs", nargs="+")
    parser.add_argument("--split", choices=EVALUATED_SPLITS)
    parser.add_argument("--notes", type=Path, help="A file of note ids, in place of --split")
    args = parser.parse_args()
    with (HERE / "split.csv").open() as file:
        rows = [row for row in csv.DictReader(file) if row["split"] in EVALUATED_SPLITS]
    labels = {row["note_id"]: row["label"] for row in rows}
    wanted = set(args.notes.read_text().split()) if args.notes else {row["note_id"] for row in rows if row["split"] == args.split}
    shares = {run: pass_shares(run) for run in args.runs}
    common = sorted(wanted.intersection(*(s.keys() for s in shares.values())))
    print(f"{len(common)} notes judged by every run\n")
    print(f"{'run':<14}{'samples':>8}{'helpful':>9}{'unhelpful':>10}{'pass helpful':>14}{'pass unhelpful':>16}{'J':>7}{'precision':>11}{'AUC':>7}")
    for run in args.runs:
        s = scores(shares[run], labels, common)
        samples = sum(sample_counts(run)[n] for n in common) / len(common)
        print(f"{run:<14}{samples:>8.1f}{s['helpful']:>9}{s['unhelpful']:>10}{s['tpr']:>14.0%}{s['fpr']:>16.0%}{s['j']:>7.2f}{s['precision']:>11.0%}{auc(mean_probabilities(run), labels, common):>7.2f}")
    if len(args.runs) == 2:
        low, high = bootstrap_difference(shares[args.runs[0]], shares[args.runs[1]], labels, common)
        print(f"\nJ of {args.runs[1]} minus {args.runs[0]}: 90% interval {low:+.2f} to {high:+.2f}")


if __name__ == "__main__":
    main()
