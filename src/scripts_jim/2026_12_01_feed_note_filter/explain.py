"""Which inputs the best feed note filter relies on (GOO-902).

Trains the tree with raw inputs plus the formula and ratios on the training
posts, as train.py does, and prints how much the validation AUC falls when one
input's values are shuffled across posts (permutation importance).

Run from the worktree root:
  uv run --with pandas --with pyarrow --with scikit-learn src/scripts_jim/2026_12_01_feed_note_filter/explain.py
"""

import sys
from pathlib import Path

import pandas as pd
from sklearn.inspection import permutation_importance

sys.path.insert(0, str(Path(__file__).parent))
from train import DATA_DIR, FEATURE_SETS, fit  # noqa: E402

BEST = "tree, raw inputs + formula and ratios"
SHUFFLES = 10
SHOWN = 12


def importances(df: pd.DataFrame) -> pd.Series:
    build = FEATURE_SETS[BEST]
    train, val = df[df["split"] == "train"], df[df["split"] == "val"]
    model = fit(build(train), train["helpful"].to_numpy())
    result = permutation_importance(model, build(val), val["helpful"].to_numpy(), scoring="roc_auc", n_repeats=SHUFFLES, random_state=0)
    return pd.Series(result.importances_mean, index=build(val).columns).sort_values(ascending=False).head(SHOWN)


if __name__ == "__main__":
    print("Validation AUC lost when the input is shuffled:")
    print(importances(pd.read_parquet(DATA_DIR / "dataset.parquet")).round(4).to_string())
