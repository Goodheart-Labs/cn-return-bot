"""Which inputs the best feed note filter relies on (GOO-902).

Trains the tree with raw inputs plus the formula and ratios, as train.py does,
and prints how much the test AUC falls when one input's values are shuffled
across posts (permutation importance).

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
SHOWN = 15

df = pd.read_parquet(DATA_DIR / "dataset.parquet")
build = FEATURE_SETS[BEST]
train, val, test = (df[df["split"] == split] for split in ("train", "val", "test"))
model = fit(build(train), train["helpful"].to_numpy(), build(val), val["helpful"].to_numpy())
importance = permutation_importance(model, build(test), test["helpful"].to_numpy(), scoring="roc_auc", n_repeats=SHUFFLES, random_state=0)
ranked = pd.Series(importance.importances_mean, index=build(test).columns).sort_values(ascending=False)
print("Test AUC lost when the input is shuffled:")
print(ranked.head(SHOWN).round(4).to_string())
