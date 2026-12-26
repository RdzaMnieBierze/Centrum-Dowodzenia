import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from app.db.database import Database
from app.db.schema import DatabaseInitializer
from app.services.darts_service import DartsService
from app.services.darts_statistics import darts_statistics
from app.services.darts_storage import SQLiteDartsStorage
from tests.test_darts_service import ANTEK, JULKA, MATCH_ID, dart, turn, write


T20 = dart(20, 3)
MISS = dart(0)
OPEN_180 = turn(ANTEK, T20, T20, T20)
CLOSE_121 = turn(ANTEK, T20, dart(17, 3), dart(5, 2))
JULKA_3 = turn(JULKA, MISS, dart(20), dart(5, 2))


class DartsStatisticsTests(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        db = Database(Path(tmp.name) / "stats.sqlite3")
        DatabaseInitializer(db).run()
        self.darts = DartsService(SQLiteDartsStorage(db), lambda: [ANTEK, JULKA])

    def stats(self, profile_id="1"):
        return darts_statistics(f"profile:{profile_id}", self.darts.list_matches(profile_id))

    def test_solo_clock_saves_time_without_competitive_wins_or_x01_records(self):
        steps = [dict(turn(ANTEK), timeMs=1000)] + [
            dict(turn(ANTEK, dart(i)), timeMs=1000 + i * 800) for i in range(1, 21)
        ]
        self.darts.save_match("1", MATCH_ID, write(legs=[steps], players=[ANTEK], mode="clock"))
        result = self.stats()
        self.assertEqual(result["summary"]["match_wins"], 0)
        self.assertEqual(result["summary"]["leg_wins"], 0)
        self.assertEqual(result["summary"]["matches_finished"], 0)
        self.assertEqual(result["summary"]["legs_finished"], 0)
        self.assertEqual(result["summary"]["darts_thrown"], 20)
        self.assertIsNone(result["summary"]["average"])
        self.assertIsNone(result["summary"]["highest_checkout"])
        self.assertIsNone(result["summary"]["best_leg"])
        self.assertEqual(result["other_modes"], [{"mode": "clock", "matches": 1, "match_wins": 0}])
        self.assertEqual(result["matches"][0]["legs"][0]["time_ms"], 16000)
        self.darts.save_match("1", "3" * 32, write(legs=[[OPEN_180]], players=[ANTEK]))
        self.assertEqual(self.stats()["summary"]["average"], 180)

    def test_weighted_average_and_hit_shares_include_busts_misses_and_formats(self):
        visits = [OPEN_180, JULKA_3, turn(ANTEK, T20, T20), turn(JULKA, dart(25), MISS, dart(18, 3)), CLOSE_121]
        self.darts.save_match("1", MATCH_ID, write(legs=[visits]))
        self.darts.save_match("1", "b" * 32, write(legs=[[turn(ANTEK, MISS, dart(20), dart(20, 2))]], startScore=501))
        self.darts.save_match("1", "c" * 32, write(legs=[[turn(JULKA, dart(1), dart(2), dart(3))]], players=[JULKA], startScore=701))

        result = self.stats()
        summary = result["summary"]
        self.assertEqual((summary["points"], summary["darts_thrown"], summary["misses"]), (361, 11, 1))
        self.assertAlmostEqual(summary["average"], 3 * 361 / 11)
        self.assertEqual((summary["matches"], summary["match_wins"], summary["leg_wins"]), (2, 1, 1))
        self.assertEqual((summary["visits_100"], summary["visits_140"], summary["visits_180"]), (2, 1, 1))
        self.assertEqual(summary["best_visit"]["points"], 180)
        self.assertEqual(summary["highest_checkout"]["points"], 121)
        self.assertEqual(summary["best_leg"]["match_id"], MATCH_ID)
        self.assertEqual([mode["points"] for mode in result["by_format"]], [301, 60, 0])
        self.assertEqual({match["id"]: match["darts_thrown"] for match in result["matches"]}, {MATCH_ID: 8, "b" * 32: 3})

        field20 = next(field for field in result["fields"] if field["field"] == 20)
        self.assertEqual((field20["single"], field20["double"], field20["triple"]), (1, 1, 6))
        self.assertAlmostEqual(field20["percent_of_darts"], 100 * 8 / 11)
        self.assertEqual(result["multipliers"][2]["percent_of_hits"], 70)
        self.assertEqual(self.stats("2")["summary"]["matches"], 3)
        self.assertIsNone(self.stats("2")["summary"]["highest_checkout"])

    def test_short_checkout_and_finishing_date_after_live_saves(self):
        visits = [OPEN_180, turn(ANTEK, T20, dart(20, 2), dart(1)), turn(ANTEK, dart(10, 2))]
        self.darts.save_match("1", MATCH_ID, write(players=[ANTEK]))
        for revision in range(1, 4):
            saved = self.darts.save_match("1", MATCH_ID, write(revision, [visits[:revision]], [ANTEK]))

        stats = self.stats()["summary"]
        self.assertEqual(stats["darts_thrown"], 7)
        self.assertEqual(stats["average"], 129)
        self.assertEqual(stats["best_visit"]["points"], 180)
        self.assertEqual(stats["highest_checkout"]["points"], 20)
        self.assertEqual(stats["best_leg"]["finished_at"], saved.finished_at)
        self.assertIsNotNone(stats["best_leg"]["finished_at"])

    def test_all_players_finishing_mode_uses_actual_leg_completion(self):
        turns = [OPEN_180, turn(JULKA, T20, T20, T20), CLOSE_121]
        self.darts.save_match("1", MATCH_ID, write(legs=[turns], legEnd="all"))
        active = self.stats()["summary"]
        self.assertEqual(active["match_wins"], 0)
        self.assertEqual(active["leg_wins"], 0)
        self.assertIsNone(active["best_leg"])

        turns.append(turn(JULKA, T20, dart(17, 3), dart(5, 2)))
        self.darts.save_match("2", MATCH_ID, write(1, [turns], legEnd="all"))
        finished = self.stats()["summary"]
        self.assertEqual((finished["match_wins"], finished["leg_wins"]), (1, 1))
        self.assertIsNotNone(finished["best_leg"])
        self.assertEqual(self.stats("2")["summary"]["match_wins"], 0)

    def test_correction_replaces_records_using_only_the_latest_revision(self):
        turns = [OPEN_180, JULKA_3, CLOSE_121]
        self.darts.save_match("1", MATCH_ID, write(legs=[turns]))
        self.assertEqual(self.stats()["summary"]["best_visit"]["points"], 180)

        corrected = write(1, [turns[1:]])
        self.darts.save_match("2", MATCH_ID, corrected)
        self.darts.save_match("2", MATCH_ID, corrected)
        result = self.stats()
        self.assertEqual(len(result["matches"]), 1)
        self.assertEqual(result["summary"]["points"], 121)
        self.assertEqual(result["summary"]["best_visit"]["points"], 121)
        self.assertIsNone(result["summary"]["best_leg"])
        self.assertIsNone(result["summary"]["highest_checkout"])
        self.assertEqual(result["summary"]["match_wins"], 0)
        self.assertIsNone(self.stats("3")["summary"]["average"])

    def test_deciding_leg_counts_as_a_win_and_delete_clears_all_participants_records(self):
        winning_leg = [OPEN_180, JULKA_3, CLOSE_121]
        saved = self.darts.save_match("1", MATCH_ID, write(legs=[winning_leg] * 3, legCount=5))
        self.assertEqual(self.stats()["summary"]["match_wins"], 1)
        self.assertEqual(self.stats("2")["summary"]["legs_finished"], 3)
        self.darts.delete_match("1", MATCH_ID, saved.revision)
        for profile in ("1", "2"):
            result = self.stats(profile)
            self.assertEqual(result["matches"], [])
            self.assertEqual(result["summary"]["darts_thrown"], 0)
            self.assertEqual(result["summary"]["match_wins"], 0)
            self.assertIsNone(result["summary"]["highest_checkout"])
            self.assertIsNone(result["summary"]["best_leg"])


if __name__ == "__main__":
    unittest.main()
