"""Train and compare note filters on the feed dataset (GOO-835, GOO-902).

Every filter gives each post a score. The threshold is chosen on the
validation posts so that 90% (or 95%) of their helpful-note posts pass, and is
then applied unchanged to the test posts. A filter is good when the test posts
it passes hold that share of the helpful-note posts while being as few as
possible.

The filters compared:
- one number alone: velocity (views per hour of age), or the live formula's
  predicted views still to come,
- the tree model on the raw inputs only (both readings of every count, age,
  profile, note requests, author history),
- the same with the formula's prediction and the speed between the two
  readings added as inputs,
- the same without the note requests, whose reading is not always from before
  the decision.

Both evaluated on all posts, and on the posts that clear the X run's floor of
200,000 predicted views to come, which are the ones the X run picks from today.

Run from the worktree root:
  uv run --with pandas --with pyarrow --with scikit-learn src/scripts_jim/2026_12_01_feed_note_filter/train.py
"""

from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingClassifier, HistGradientBoostingRegressor
from sklearn.metrics import r2_score, roc_auc_score

DATA_DIR = Path("/home/jim/dev/data/goo-835/feed")
COUNTS = ["impressions", "likes", "retweets", "replies", "quotes", "bookmarks"]
TIER_RANK = {"small": 0, "large": 1, "xl": 2}
VIEWS_TO_COME_FLOOR = 200_000
TARGET_RECALLS = (0.90, 0.95)
LEARNING_RATES = (0.03, 0.1)
LEAF_SIZES = (40, 120)
MAX_ITERATIONS = 2000
EARLY_STOPPING_ROUNDS = 50
BOOTSTRAP_SAMPLES = 2000


def raw_features(df: pd.DataFrame) -> pd.DataFrame:
    """What a filter sees at the decision, without any combination of them that
    we worked out by hand. Counts are on a log scale, which changes nothing for
    a tree but keeps the tables readable."""
    features = {}
    for count in COUNTS:
        for reading in ("0", "1"):
            features[f"log_{count}_{reading}"] = np.log10(df[f"{count}_{reading}"].astype(float) + 1)
    features.update({
        "minutes_between_readings": (df["observed_at_1"] - df["observed_at_0"]).dt.total_seconds() / 60,
        "age_hours": df["age_hours"],
        "tier_0": df["tier_0"].map(TIER_RANK),
        "tier_1": df["tier_1"].map(TIER_RANK),
        "xl_rank_0": df["xl_rank_0"],
        "xl_rank_1": df["xl_rank_1"],
        "log_followers": np.log10(df["author_followers"].astype(float) + 1),
        "log_author_tweets": np.log10(df["author_tweet_count"].astype(float) + 1),
        "has_video": df["has_video"].astype(float),
        "has_photo": df["has_photo"].astype(float),
        "media_count": df["media_count"].astype(float),
        "video_seconds": df["video_duration_ms"].astype(float) / 1000,
        "is_quote": (df["referenced_type"] == "quoted").astype(float),
        "is_reply": (df["referenced_type"] == "replied_to").astype(float),
        "text_length": df["text"].fillna("").str.len(),
        "has_link": df["text"].fillna("").str.contains("https://t.co/").astype(float),
        "hour_utc": df["observed_at_1"].dt.hour,
        "note_requests": df["note_requests"].astype(float),
        "suggested_source_links": df["suggested_source_links"].astype(float),
        "author_prior_posts": df["author_prior_posts"],
        "author_prior_noted": df["author_prior_noted"],
        "author_prior_helpful": df["author_prior_helpful"],
    })
    return pd.DataFrame(features, index=df.index)


def engineered_features(df: pd.DataFrame) -> pd.DataFrame:
    """Combinations a tree cannot easily build from the raw inputs: the speed
    between the two readings, the live formula's prediction, and the shares of
    viewers who reacted."""
    impressions = df["impressions_1"].astype(float).clip(lower=1)
    features = {
        "log_speed_per_hour": np.log10(df["speed_per_hour"] + 1),
        "log_views_to_come": np.log10(df["views_to_come"] + 1),
        "log_velocity": np.log10(impressions / df["age_hours"].clip(lower=0.25)),
        "author_prior_helpful_rate": (df["author_prior_helpful"] + 0.1) / (df["author_prior_posts"] + 1),
    }
    for count in COUNTS[1:]:
        features[f"{count}_per_view"] = df[f"{count}_1"].astype(float) / impressions
    return pd.DataFrame(features, index=df.index)


def fit(features: pd.DataFrame, labels: np.ndarray, val_features: pd.DataFrame, val_labels: np.ndarray) -> HistGradientBoostingClassifier:
    """Picks the learning rate, leaf size and number of trees on the
    validation posts, by AUC, and returns the best model."""
    best, best_auc = None, -1.0
    for learning_rate in LEARNING_RATES:
        for leaf_size in LEAF_SIZES:
            model = HistGradientBoostingClassifier(
                learning_rate=learning_rate, max_iter=MAX_ITERATIONS, max_leaf_nodes=15, min_samples_leaf=leaf_size,
                l2_regularization=1.0, early_stopping=True, validation_fraction=0.15, n_iter_no_change=EARLY_STOPPING_ROUNDS,
                scoring="roc_auc", random_state=0,
            ).fit(features, labels)
            auc = roc_auc_score(val_labels, model.predict_proba(val_features)[:, 1])
            if auc > best_auc:
                best, best_auc = model, auc
    return best


def threshold_for_recall(scores: np.ndarray, labels: np.ndarray, recall: float) -> float:
    positive_scores = np.sort(scores[labels])
    return positive_scores[int(np.floor((1 - recall) * len(positive_scores)))]


def evaluate(name: str, val_scores, test_scores, val: pd.DataFrame, test: pd.DataFrame) -> dict:
    """Two views of one filter. "Best possible" puts the threshold where it
    keeps exactly the target share of the test's helpful-note posts, which
    compares filters without the noise of a threshold set on about 110
    validation positives. The "aim" rows use the validation threshold, as a
    live filter would."""
    test_labels = test["helpful"].to_numpy()
    row = {"filter": name, "test AUC": roc_auc_score(test_labels, test_scores)}
    for recall in TARGET_RECALLS:
        threshold = threshold_for_recall(np.asarray(test_scores), test_labels, recall)
        row[f"best possible pass rate at {int(recall * 100)}% recall"] = (np.asarray(test_scores) >= threshold).mean()
    for recall in TARGET_RECALLS:
        threshold = threshold_for_recall(np.asarray(val_scores), val["helpful"].to_numpy(), recall)
        passed = np.asarray(test_scores) >= threshold
        pct = int(recall * 100)
        row[f"recall (aim {pct}%)"] = passed[test["helpful"].to_numpy()].mean()
        row[f"pass rate (aim {pct}%)"] = passed.mean()
        for outcome in ("noted, none helpful", "no notes"):
            row[f"pass {outcome} (aim {pct}%)"] = passed[(test["outcome"] == outcome).to_numpy()].mean()
    return row


FEATURE_SETS = {
    "tree, raw inputs": raw_features,
    "tree, raw inputs + formula and ratios": lambda d: pd.concat([raw_features(d), engineered_features(d)], axis=1),
    "tree, + formula, without note requests": lambda d: pd.concat([raw_features(d), engineered_features(d)], axis=1).drop(columns=["note_requests", "suggested_source_links"]),
}


def score_all(df: pd.DataFrame) -> pd.DataFrame:
    """Each filter's score for every post. The trees learn on all training
    posts, whatever their predicted views."""
    train, val = df[df["split"] == "train"], df[df["split"] == "val"]
    scores = pd.DataFrame({
        "velocity alone": df["impressions_1"] / df["age_hours"].clip(lower=0.25),
        "views-to-come formula alone": df["views_to_come"],
    }, index=df.index)
    for name, build in FEATURE_SETS.items():
        model = fit(build(train), train["helpful"].to_numpy(), build(val), val["helpful"].to_numpy())
        scores[name] = model.predict_proba(build(df))[:, 1]
    return scores


def compare(df: pd.DataFrame, scores: pd.DataFrame, title: str) -> None:
    val, test = df[df["split"] == "val"], df[df["split"] == "test"]
    rows = [evaluate(name, scores.loc[val.index, name], scores.loc[test.index, name], val, test) for name in scores.columns]
    print(f"\n{title}: val {len(val)} posts ({val['helpful'].mean():.1%} helpful), test {len(test)} ({test['helpful'].mean():.1%})")
    print(pd.DataFrame(rows).set_index("filter").T.round(3).to_string())


def bootstrap_auc_gain(df: pd.DataFrame, scores: pd.DataFrame, better: str, worse: str) -> str:
    """A 90% interval for how much higher `better`'s test AUC is, from
    resampling the test posts."""
    test = df[df["split"] == "test"]
    labels = test["helpful"].to_numpy()
    a, b = scores.loc[test.index, better].to_numpy(), scores.loc[test.index, worse].to_numpy()
    rng = np.random.default_rng(0)
    gains = []
    for _ in range(BOOTSTRAP_SAMPLES):
        sample = rng.integers(0, len(test), len(test))
        if labels[sample].any():
            gains.append(roc_auc_score(labels[sample], a[sample]) - roc_auc_score(labels[sample], b[sample]))
    low, high = np.quantile(gains, [0.05, 0.95])
    return f"AUC of '{better}' minus '{worse}': {np.mean(gains):+.3f}, 90% interval {low:+.3f} to {high:+.3f}"


def can_trees_learn_the_formula(df: pd.DataFrame) -> None:
    """Jim's question: can the tree model build the views-to-come formula out of
    the raw inputs by itself? Here a tree regressor of the same kind learns the
    formula's own output from the raw inputs, with a lot of trees and no limit
    from a noisy label, and we see how close it gets on the test posts."""
    train, test = df[df["split"] == "train"], df[df["split"] == "test"]
    target = lambda d: np.log10(d["views_to_come"] + 1)
    for name, columns in [("raw inputs", None), ("the two view readings, the gap between them and the age", ["log_impressions_0", "log_impressions_1", "minutes_between_readings", "age_hours"])]:
        x_train, x_test = raw_features(train), raw_features(test)
        if columns:
            x_train, x_test = x_train[columns], x_test[columns]
        model = HistGradientBoostingRegressor(max_iter=MAX_ITERATIONS, learning_rate=0.05, early_stopping=True, n_iter_no_change=EARLY_STOPPING_ROUNDS, random_state=0).fit(x_train, target(train))
        error = np.abs(model.predict(x_test) - target(test))
        print(f"tree learning log10(views to come) from {name}: R² {r2_score(target(test), model.predict(x_test)):.3f}, "
              f"median error a factor of {10 ** np.median(error):.2f}, 90th percentile a factor of {10 ** np.quantile(error, 0.9):.1f}")


def main() -> None:
    df = pd.read_parquet(DATA_DIR / "dataset.parquet")
    print(pd.crosstab(df["split"], df["outcome"]).to_string())
    scores = score_all(df)
    scores.to_parquet(DATA_DIR / "scores.parquet")
    compare(df, scores, "All posts that entered the feed")
    above_floor = df[df["views_to_come"] >= VIEWS_TO_COME_FLOOR]
    compare(above_floor, scores, f"Posts above the X run's floor of {VIEWS_TO_COME_FLOOR:,} predicted views to come")
    print()
    print(bootstrap_auc_gain(df, scores, "tree, raw inputs + formula and ratios", "tree, raw inputs"))
    print(bootstrap_auc_gain(df, scores, "tree, raw inputs + formula and ratios", "views-to-come formula alone"))
    print(bootstrap_auc_gain(above_floor, scores, "tree, raw inputs + formula and ratios", "tree, raw inputs"))
    print(bootstrap_auc_gain(above_floor, scores, "tree, raw inputs + formula and ratios", "views-to-come formula alone"))
    print()
    can_trees_learn_the_formula(df)


if __name__ == "__main__":
    main()
