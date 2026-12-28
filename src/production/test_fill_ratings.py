"""Run from repo root: python -m unittest discover -s src/production -p 'test_*.py'"""

import tempfile
import unittest
from pathlib import Path
from unittest import mock

import fill_ratings
from fill_ratings import newest_complete_day


class NewestCompleteDay(unittest.TestCase):
    def test_a_day_still_uploading_is_passed_over(self):
        # 27 Dec 2026 at 06:05Z: 2 of 9 rating partitions were up.
        days = [("2026/12/27", 5, 2), ("2026/12/26", 5, 9), ("2026/12/25", 5, 9)]
        self.assertEqual(newest_complete_day(days), ("2026/12/26", 5, 9))

    def test_a_day_with_no_files_yet_is_passed_over(self):
        self.assertEqual(newest_complete_day([("2026/12/28", 0, 0), ("2026/12/27", 5, 9)]), ("2026/12/27", 5, 9))

    def test_the_newest_day_wins_when_it_is_whole(self):
        self.assertEqual(newest_complete_day([("2026/12/27", 5, 9), ("2026/12/26", 5, 9)]), ("2026/12/27", 5, 9))

    def test_a_new_partition_is_picked_up(self):
        self.assertEqual(newest_complete_day([("2026/12/27", 5, 10), ("2026/12/26", 5, 9)]), ("2026/12/27", 5, 10))

    def test_notes_and_ratings_come_from_one_day(self):
        days = [("2026/12/27", 3, 9), ("2026/12/26", 5, 9)]
        self.assertEqual(newest_complete_day(days), ("2026/12/26", 5, 9))

    def test_nothing_to_read(self):
        self.assertIsNone(newest_complete_day([("2026/12/27", 0, 0)]))
        self.assertIsNone(newest_complete_day([]))


class ReadsOneDay(unittest.TestCase):
    """The stream path with a downloader that writes small files instead of fetching 40 GB."""

    def setUp(self):
        self.dir = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.enterContext(mock.patch.object(fill_ratings, "CN_DATA_DIR", self.dir))
        self.asked = []
        self.rated_note = "n1"
        self.enterContext(mock.patch.object(fill_ratings, "download_and_extract", self.download))

    def download(self, file_type, partition, date_str):
        self.asked.append((file_type, partition, date_str))
        if partition == "ratings-00001.tsv" and self.rated_note is None:
            return False
        if (self.dir / partition).exists():  # as the real one does: a file on disk is kept
            return True
        note = self.rated_note if partition == "ratings-00001.tsv" else "someone-elses"
        (self.dir / partition).write_text(f"noteId\thelpfulnessLevel\thelpfulClear\n{note}\tHELPFUL\t1\n")
        return True

    def test_every_shard_comes_from_the_chosen_day_and_a_stale_copy_is_replaced(self):
        (self.dir / "ratings-00000.tsv").write_text("noteId\thelpfulnessLevel\nn1\tNOT_HELPFUL\n")
        aggregates = fill_ratings.aggregate_ratings({"n1"}, ("2026/12/26", 5, 2))
        self.assertEqual(self.asked, [("noteRatings", "ratings-00000.tsv", "2026/12/26"), ("noteRatings", "ratings-00001.tsv", "2026/12/26")])
        self.assertEqual((aggregates["n1"]["helpful_count"], aggregates["n1"]["not_helpful_count"]), (1, 0))
        self.assertEqual(list(self.dir.iterdir()), [])

    def test_no_match_fails(self):
        with self.assertRaises(SystemExit):
            fill_ratings.aggregate_ratings({"not-in-the-dump"}, ("2026/12/26", 5, 2))

    def test_a_missing_shard_fails(self):
        self.rated_note = None
        with self.assertRaisesRegex(SystemExit, "failed to download ratings-00001.tsv"):
            fill_ratings.aggregate_ratings({"n1", "someone-elses"}, ("2026/12/26", 5, 2))


if __name__ == "__main__":
    unittest.main()
