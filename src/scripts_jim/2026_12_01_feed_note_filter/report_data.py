"""The numbers behind the feed note filter page (GOO-902).

Reads the dataset and the validation scores that train.py saved, and writes
report_data.json next to them. For each filter and each population it holds
the curve of the share of other posts filtered out against the share of
helpful-note posts let through, the share filtered out at 90% let through with
a bootstrap interval, and the inputs the best tree relies on. Only validation
posts are used.

Run from the worktree root after train.py:
  uv run --with pandas --with pyarrow --with scikit-learn src/scripts_jim/2026_12_01_feed_note_filter/report_data.py
"""

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.metrics import roc_auc_score, roc_curve

sys.path.insert(0, str(Path(__file__).parent))
from explain import importances  # noqa: E402
from train import DATA_DIR, OUTCOMES_OTHER_THAN_HELPFUL, VIEWS_TO_COME_FLOOR, threshold_for_recall  # noqa: E402

FILTERS = ["velocity alone", "views-to-come formula alone", "tree, raw inputs", "tree, raw inputs + formula and ratios", "tree, + formula, without note requests"]
FILTERED_OUT_GRID = np.round(np.arange(0, 1.0001, 0.01), 2)
LET_THROUGH = 0.9
BOOTSTRAP_SAMPLES = 1000
MIN_HELPFUL_IN_SAMPLE = 10


def filtered_out_at(scores: np.ndarray, labels: np.ndarray, let_through: float) -> float:
    passed = scores >= threshold_for_recall(scores, labels, let_through)
    return float(1 - passed[~labels].mean())


def curve(scores: np.ndarray, labels: np.ndarray) -> list:
    """For each share of other posts filtered out, the largest share of
    helpful-note posts a threshold can let through at the same time."""
    false_positive, true_positive, _ = roc_curve(labels, scores)
    return [round(float(true_positive[false_positive <= 1 - x + 1e-9].max()), 4) for x in FILTERED_OUT_GRID]


def population(posts: pd.DataFrame, scores: pd.DataFrame) -> dict:
    labels = posts["helpful"].to_numpy()
    rng = np.random.default_rng(0)
    samples = [s for s in (rng.integers(0, len(posts), len(posts)) for _ in range(BOOTSTRAP_SAMPLES)) if labels[s].sum() >= MIN_HELPFUL_IN_SAMPLE]
    filters = {}
    for name in FILTERS:
        values = scores.loc[posts.index, name].to_numpy()
        passed = values >= threshold_for_recall(values, labels, LET_THROUGH)
        boot = [filtered_out_at(values[s], labels[s], LET_THROUGH) for s in samples]
        filters[name] = {
            "auc": round(float(roc_auc_score(labels, values)), 3),
            "curve": curve(values, labels),
            "filtered_out_at_90": round(filtered_out_at(values, labels, LET_THROUGH), 4),
            "interval_at_90": [round(float(q), 4) for q in np.quantile(boot, [0.05, 0.95])],
            "by_outcome_at_90": {o: round(float(1 - passed[(posts["outcome"] == o).to_numpy()].mean()), 4) for o in OUTCOMES_OTHER_THAN_HELPFUL},
        }
    return {"posts": int(len(posts)), "helpful": int(labels.sum()), "filters": filters}


def main() -> None:
    df = pd.read_parquet(DATA_DIR / "dataset.parquet")
    scores = pd.read_parquet(DATA_DIR / "scores_val.parquet")
    val = df[df["split"] == "val"]
    data = {
        "grid": FILTERED_OUT_GRID.tolist(),
        "splits": {split: {"posts": int(len(part)), "first": str(part["observed_at_1"].min()), "last": str(part["observed_at_1"].max()), **{k: int(v) for k, v in part["outcome"].value_counts().items()}} for split, part in df.groupby("split")},
        "populations": {"all": population(val, scores), "above_floor": population(val[val["views_to_come"] >= VIEWS_TO_COME_FLOOR], scores)},
        "importances": [[name, round(float(value), 4)] for name, value in importances(df).items()],
    }
    (DATA_DIR / "report_data.json").write_text(json.dumps(data))
    for key, p in data["populations"].items():
        print(key, {n: (f["filtered_out_at_90"], f["interval_at_90"]) for n, f in p["filters"].items()})
    print(data["importances"])


if __name__ == "__main__":
    main()
