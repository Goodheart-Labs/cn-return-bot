"""Run from repo root: python -m unittest discover -s src/production -p 'test_*.py'"""

import unittest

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


if __name__ == "__main__":
    unittest.main()
