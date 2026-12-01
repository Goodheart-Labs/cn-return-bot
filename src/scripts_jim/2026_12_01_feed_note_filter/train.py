"""Train and compare note filters on the feed dataset (GOO-835, GOO-902).

Every filter gives each post a score, and a threshold on the score decides
which posts pass to the note writers. Each threshold keeps some share of the
helpful-note posts and filters out some share of the other posts. We report
both on the validation posts, at the thresholds that keep 90% and 95% of the
helpful-note posts. The test posts stay unused until the design is settled.

The trees learn on the training posts only. Their settings are fixed, and the
number of trees is chosen by early stopping on a random 15% of the training
posts, so nothing is tuned on the validation posts.

The filters compared:
- one number alone: velocity (views per hour of age), or the live formula's
  predicted views still to come,
- the tree model on the raw inputs only (both readings of every count, age,
  profile, note requests, author history),
- the same with the formula's prediction and the speed between the two
  readings added as inputs,
- the same without the note requests, whose reading is not always from before
  the decision.

Each is evaluated on all validation posts, and on those that clear the X run's
floor of 200,000 predicted views to come, which are the ones it picks from today.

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
LEARNING_RATE = 0.05
MIN_POSTS_PER_LEAF = 80
MAX_ITERATIONS = 2000
EARLY_STOPPING_ROUNDS = 50
EARLY_STOPPING_SHARE = 0.15
BOOTSTRAP_SAMPLES = 2000
OUTCOMES_OTHER_THAN_HELPFUL = ("noted, none helpful", "no notes")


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


FEATURE_SETS = {
    "tree, raw inputs": raw_features,
    "tree, raw inputs + formula and ratios": lambda d: pd.concat([raw_features(d), engineered_features(d)], axis=1),
    "tree, + formula, without note requests": lambda d: pd.concat([raw_features(d), engineered_features(d)], axis=1).drop(columns=["note_requests", "suggested_source_links"]),
}


def fit(features: pd.DataFrame, labels: np.ndarray) -> HistGradientBoostingClassifier:
    return HistGradientBoostingClassifier(
        learning_rate=LEARNING_RATE, max_iter=MAX_ITERATIONS, max_leaf_nodes=15, min_samples_leaf=MIN_POSTS_PER_LEAF,
        l2_regularization=1.0, early_stopping=True, validation_fraction=EARLY_STOPPING_SHARE,
        n_iter_no_change=EARLY_STOPPING_ROUNDS, scoring="roc_auc", random_state=0,
    ).fit(features, labels)


def score_validation(df: pd.DataFrame) -> pd.DataFrame:
    """Each filter's score for every validation post."""
    train, val = df[df["split"] == "train"], df[df["split"] == "val"]
    scores = pd.DataFrame({
        "velocity alone": val["impressions_1"] / val["age_hours"].clip(lower=0.25),
        "views-to-come formula alone": val["views_to_come"],
    }, index=val.index)
    for name, build in FEATURE_SETS.items():
        scores[name] = fit(build(train), train["helpful"].to_numpy()).predict_proba(build(val))[:, 1]
    return scores


def threshold_for_recall(scores: np.ndarray, labels: np.ndarray, recall: float) -> float:
    positive_scores = np.sort(scores[labels])
    return positive_scores[int(np.floor((1 - recall) * len(positive_scores)))]


def evaluate(name: str, scores: np.ndarray, posts: pd.DataFrame) -> dict:
    labels = posts["helpful"].to_numpy()
    row = {"filter": name, "AUC": roc_auc_score(labels, scores)}
    for recall in TARGET_RECALLS:
        passed = scores >= threshold_for_recall(scores, labels, recall)
        pct = int(recall * 100)
        row[f"other posts filtered out, keeping {pct}%"] = 1 - passed[~labels].mean()
        for outcome in OUTCOMES_OTHER_THAN_HELPFUL:
            row[f"  of them {outcome}, keeping {pct}%"] = 1 - passed[(posts["outcome"] == outcome).to_numpy()].mean()
    return row


def compare(posts: pd.DataFrame, scores: pd.DataFrame, title: str) -> None:
    rows = [evaluate(name, scores.loc[posts.index, name].to_numpy(), posts) for name in scores.columns]
    print(f"\n{title}: {len(posts)} validation posts, {int(posts['helpful'].sum())} with a helpful note")
    print(pd.DataFrame(rows).set_index("filter").T.round(3).to_string())


def bootstrap_auc_gain(posts: pd.DataFrame, scores: pd.DataFrame, better: str, worse: str) -> str:
    """A 90% interval for how much higher `better`'s AUC is, from resampling
    the validation posts."""
    labels = posts["helpful"].to_numpy()
    a, b = scores.loc[posts.index, better].to_numpy(), scores.loc[posts.index, worse].to_numpy()
    rng = np.random.default_rng(0)
    gains = []
    for _ in range(BOOTSTRAP_SAMPLES):
        sample = rng.integers(0, len(posts), len(posts))
        if labels[sample].any():
            gains.append(roc_auc_score(labels[sample], a[sample]) - roc_auc_score(labels[sample], b[sample]))
    low, high = np.quantile(gains, [0.05, 0.95])
    return f"AUC of '{better}' minus '{worse}': {np.mean(gains):+.3f}, 90% interval {low:+.3f} to {high:+.3f}"


def can_trees_learn_the_formula(df: pd.DataFrame) -> None:
    """Jim's question: can the tree model build the views-to-come formula out of
    the raw inputs by itself? Here a tree regressor of the same kind learns the
    formula's own output from the raw inputs, with no noise in the target, and
    we see how close it gets on the validation posts."""
    train, val = df[df["split"] == "train"], df[df["split"] == "val"]
    target = lambda d: np.log10(d["views_to_come"] + 1)
    reading_columns = ["log_impressions_0", "log_impressions_1", "minutes_between_readings", "age_hours"]
    for name, columns in [("all raw inputs", None), ("only the two view readings, the gap between them and the age", reading_columns)]:
        x_train, x_val = raw_features(train), raw_features(val)
        if columns:
            x_train, x_val = x_train[columns], x_val[columns]
        model = HistGradientBoostingRegressor(max_iter=MAX_ITERATIONS, learning_rate=LEARNING_RATE, early_stopping=True, n_iter_no_change=EARLY_STOPPING_ROUNDS, random_state=0).fit(x_train, target(train))
        error = np.abs(model.predict(x_val) - target(val))
        print(f"tree learning log10(views to come) from {name}: R² {r2_score(target(val), model.predict(x_val)):.3f}, "
              f"median error a factor of {10 ** np.median(error):.2f}, 90th percentile a factor of {10 ** np.quantile(error, 0.9):.1f}")


def main() -> None:
    df = pd.read_parquet(DATA_DIR / "dataset.parquet")
    print(pd.crosstab(df["split"], df["outcome"]).to_string())
    scores = score_validation(df)
    scores.to_parquet(DATA_DIR / "scores_val.parquet")
    val = df[df["split"] == "val"]
    above_floor = val[val["views_to_come"] >= VIEWS_TO_COME_FLOOR]
    compare(val, scores, "All posts that entered the feed")
    compare(above_floor, scores, f"Posts above the X run's floor of {VIEWS_TO_COME_FLOOR:,} predicted views to come")
    print()
    for posts in (val, above_floor):
        print(bootstrap_auc_gain(posts, scores, "tree, raw inputs + formula and ratios", "tree, raw inputs"))
        print(bootstrap_auc_gain(posts, scores, "tree, raw inputs + formula and ratios", "views-to-come formula alone"))
    print()
    can_trees_learn_the_formula(df)


if __name__ == "__main__":
    main()
