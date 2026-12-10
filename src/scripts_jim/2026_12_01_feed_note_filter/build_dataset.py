"""Build the labelled dataset of feed posts for the note filter (GOO-835).

Population: every post that entered X's XL feed of note-eligible posts while
the feed view recorder ran (GOO-834, 2026-11-20 19:00 to 2026-11-25 20:00 UTC).
The XL feed holds the small and large feeds, so this is every post the X run
could have picked. Posts already in the feed at the recorder's first walk are
left out, because their first reading is not the moment they entered.

Decision point: the post's second reading, about 10 minutes after the first.
A filter at that point knows both readings of its counts, the post's profile
as the X run stored it, and the author's earlier posts.

Label: `helpful` is true when at least one note saying the post is misleading
is "Currently rated helpful" in the public data of 2026-11-29. That data holds
notes created until 2026-11-27 04:00, a day and a half after the last post.
`outcome` sorts every post into helpful, noted (misleading notes, none
helpful) and no notes.

Split by the time of the decision: train, then validation, then test, about
60, 20 and 20 percent of the posts.

Run from the worktree root:
  uv run --with pandas --with pyarrow src/scripts_jim/2026_12_01_feed_note_filter/build_dataset.py
"""

from pathlib import Path

import numpy as np
import pandas as pd

VIEWS_DIR = Path("/home/jim/dev/data/goo-834/views")
DATA_DIR = Path("/home/jim/dev/data/goo-835/feed")
MISLEADING = "MISINFORMED_OR_POTENTIALLY_MISLEADING"
HELPFUL = "CURRENTLY_RATED_HELPFUL"
COUNTS = ["impressions", "likes", "retweets", "replies", "quotes", "bookmarks"]
# A post whose first reading came within this time of the recorder's first
# walk was already in the feed when recording began.
FIRST_WALK_SLACK = pd.Timedelta(minutes=5)
# The second reading must come from the next walk, 10 minutes later. A longer
# gap means walks failed in between.
MAX_READING_GAP = pd.Timedelta(minutes=20)
# An author's earlier post counts towards their history only when it was seen
# at least this long before the decision, so that its notes had time to get
# their status. This is what a live filter could know.
AUTHOR_HISTORY_LAG = pd.Timedelta(days=3)
SPLIT_SHARES = {"train": 0.6, "val": 0.2}

# The live formula for predicted views still to come (src/pipeline/utils/viewsToCome.ts).
FADE_POWER = 0.731
SPEED_KEPT_AFTER_CLIFF = 0.549
FADE_AFTER_CLIFF_HOURS = 19.7
CLIFF_AGE_HOURS = 24
VIEWS_HORIZON_HOURS = 48
INTEGRATION_STEP_HOURS = 1 / 30
MIN_AGE_HOURS = 0.25


def effective_hours_left(age_hours: float) -> float:
    """A copy of effectiveHoursLeft in viewsToCome.ts."""
    a = max(age_hours, MIN_AGE_HOURS)
    t = np.arange(a + INTEGRATION_STEP_HOURS / 2, VIEWS_HORIZON_HOURS, INTEGRATION_STEP_HOURS)
    cliff_drop = np.where((a < CLIFF_AGE_HOURS) & (t >= CLIFF_AGE_HOURS), SPEED_KEPT_AFTER_CLIFF, 1.0)
    fade_after_cliff = np.exp(-(np.maximum(t, CLIFF_AGE_HOURS) - max(a, CLIFF_AGE_HOURS)) / FADE_AFTER_CLIFF_HOURS)
    return float(np.sum((t / a) ** -FADE_POWER * cliff_drop * fade_after_cliff * INTEGRATION_STEP_HOURS))


def read_views() -> pd.DataFrame:
    views = pd.concat([pd.read_parquet(path) for path in sorted(VIEWS_DIR.glob("*.parquet"))])
    views["observed_at"] = pd.to_datetime(views["observed_at"], format="ISO8601", utc=True)
    return views.sort_values(["tweet_id", "observed_at"])


def first_two_readings(views: pd.DataFrame) -> pd.DataFrame:
    """One row per post that entered the feed during recording, with its first
    two readings side by side (suffixes _0 and _1), and the last reading's views
    as `final_impressions` for analysis only."""
    by_post = views.groupby("tweet_id")
    first, second = by_post.nth(0).set_index("tweet_id"), by_post.nth(1).set_index("tweet_id")
    columns = ["observed_at", *COUNTS, "tier", "xl_rank"]
    posts = first[columns].add_suffix("_0").join(second[columns].add_suffix("_1"), how="inner")
    posts["final_impressions"] = by_post["impressions"].max()
    posts["readings"] = by_post.size()
    entered = posts["observed_at_0"] > views["observed_at"].min() + FIRST_WALK_SLACK
    next_walk = posts["observed_at_1"] - posts["observed_at_0"] <= MAX_READING_GAP
    print(f"{len(posts)} posts with two readings, {entered.sum()} entered during recording, {(entered & next_walk).sum()} of them read again by the next walk")
    return posts[entered & next_walk]


def note_labels(notes: pd.DataFrame) -> pd.DataFrame:
    misleading = notes[notes["classification"] == MISLEADING].assign(is_helpful=lambda n: n["currentStatus"] == HELPFUL)
    return misleading.groupby("tweetId").agg(notes=("noteId", "size"), helpful_notes=("is_helpful", "sum"))


def add_author_history(posts: pd.DataFrame, labels: pd.DataFrame) -> pd.DataFrame:
    """Counts the author's posts the X run saw in the feed at least
    AUTHOR_HISTORY_LAG before the decision, and how many of them got a note or
    a helpful note."""
    history = pd.read_parquet(DATA_DIR / "feed_history.parquet").dropna(subset=["author_id"])
    history["first_seen_at"] = pd.to_datetime(history["first_seen_at"], format="ISO8601", utc=True)
    history = history.join(labels, on="tweet_id").fillna({"notes": 0, "helpful_notes": 0}).sort_values("first_seen_at")
    history["noted"] = (history["notes"] > 0).astype(int)
    history["helped"] = (history["helpful_notes"] > 0).astype(int)
    grouped = {author: group for author, group in history.groupby("author_id")}
    prior = np.zeros((len(posts), 3), dtype=int)
    cutoffs = (posts["observed_at_1"] - AUTHOR_HISTORY_LAG).to_numpy()
    for row, (author, cutoff) in enumerate(zip(posts["author_id"], cutoffs)):
        group = grouped.get(author)
        if group is None:
            continue
        earlier = group[group["first_seen_at"].to_numpy() < cutoff]
        prior[row] = [len(earlier), earlier["noted"].sum(), earlier["helped"].sum()]
    return posts.assign(author_prior_posts=prior[:, 0], author_prior_noted=prior[:, 1], author_prior_helpful=prior[:, 2])


def add_profiles(posts: pd.DataFrame) -> pd.DataFrame:
    """The X run's record of each post. Its note request count is a reading
    from the moment the X run first read the post. It is kept only when that
    was no later than the decision, because later readings know more than a
    filter could."""
    profiles = pd.read_parquet(DATA_DIR / "feed_profiles.parquet").set_index("tweet_id")
    for column in ["posted_at", "first_seen_at"]:
        profiles[column] = pd.to_datetime(profiles[column], format="ISO8601", utc=True)
    posts = posts.join(profiles, how="inner")
    read_too_late = posts["first_seen_at"] > posts["observed_at_1"]
    posts.loc[read_too_late, ["note_requests", "suggested_source_links"]] = np.nan
    print(f"note requests known at the decision for {(~read_too_late).mean():.0%} of posts")
    return posts


def add_views_to_come(posts: pd.DataFrame) -> pd.DataFrame:
    hours_between = (posts["observed_at_1"] - posts["observed_at_0"]).dt.total_seconds() / 3600
    speed = (posts["impressions_1"] - posts["impressions_0"]).clip(lower=0) / hours_between
    age = (posts["observed_at_1"] - posts["posted_at"]).dt.total_seconds() / 3600
    return posts.assign(age_hours=age, speed_per_hour=speed, views_to_come=speed * age.apply(effective_hours_left))


def add_split(posts: pd.DataFrame) -> pd.DataFrame:
    decided = posts["observed_at_1"]
    train_end = decided.quantile(SPLIT_SHARES["train"]).ceil("h")
    val_end = decided.quantile(SPLIT_SHARES["train"] + SPLIT_SHARES["val"]).ceil("h")
    print(f"train until {train_end}, validation until {val_end}, test after")
    return posts.assign(split=np.select([decided < train_end, decided < val_end], ["train", "val"], "test"))


def main() -> None:
    notes = pd.read_parquet(DATA_DIR / "notes.parquet")
    labels = note_labels(notes)
    posts = add_profiles(first_two_readings(read_views()))
    posts = posts.join(labels).fillna({"notes": 0, "helpful_notes": 0})
    posts["helpful"] = posts["helpful_notes"] > 0
    posts["outcome"] = np.select([posts["helpful"], posts["notes"] > 0], ["helpful", "noted, none helpful"], "no notes")
    posts = add_views_to_come(add_author_history(posts.reset_index(names="tweet_id"), labels))
    posts = add_split(posts)
    posts.to_parquet(DATA_DIR / "dataset.parquet")
    summary = posts.groupby("split").agg(posts=("tweet_id", "size"), first=("observed_at_1", "min"), last=("observed_at_1", "max"))
    print(summary.join(pd.crosstab(posts["split"], posts["outcome"], normalize="index").round(3)).to_string())


main()
