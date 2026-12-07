from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from app.db.database import Database
from app.db.schema import DatabaseInitializer
from app.services.user_service import UserService


class ExerciseCreationTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = TemporaryDirectory()
        database = Database(Path(self.temp_dir.name) / "workout.sqlite3")
        DatabaseInitializer(database).run()
        self.service = UserService(database)
        self.profile_id = self.service.list_workout_profiles()[0]["id"]

    def tearDown(self):
        self.temp_dir.cleanup()

    def test_creates_trimmed_exercise_for_profile(self):
        exercise = self.service.create_exercise(self.profile_id, "  Skakanka  ", "duration")

        self.assertEqual(exercise["name"], "Skakanka")
        self.assertEqual(exercise["tracking_type"], "duration")
        self.assertIn(exercise, self.service.get_exercises(self.profile_id))

    def test_rejects_duplicate_exercise_case_insensitively(self):
        with self.assertRaisesRegex(ValueError, "już istnieje"):
            self.service.create_exercise(self.profile_id, " plank ", "reps")


if __name__ == "__main__":
    unittest.main()
