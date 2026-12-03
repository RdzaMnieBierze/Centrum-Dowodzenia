from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from app.db.database import Database
from app.db.schema import DatabaseInitializer
from app.models.schemas import AddExerciseSetRequest
from app.services.workout_service import WorkoutService


class WorkoutDeleteTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = TemporaryDirectory()
        self.database = Database(Path(self.temp_dir.name) / 'workout.sqlite3')
        DatabaseInitializer(self.database).run()
        self.service = WorkoutService(self.database)
        with self.database.connection() as db:
            self.profile_id = db.execute(
                "SELECT id FROM users WHERE username = 'Antek'"
            ).fetchone()['id']
            self.exercise_id = db.execute(
                "SELECT id FROM exercises WHERE user_id = ? ORDER BY sort_order LIMIT 1",
                (self.profile_id,),
            ).fetchone()['id']

    def tearDown(self):
        self.temp_dir.cleanup()

    def test_delete_workout_removes_sets_session_and_completion(self):
        workout_date = '2026-01-15'
        self.service.add_set(
            self.profile_id,
            workout_date,
            AddExerciseSetRequest(exercise_id=self.exercise_id, repetitions=12),
        )
        self.service.save_session(self.profile_id, workout_date, 600, 120)
        self.service.update_completion(self.profile_id, workout_date, True)

        self.assertTrue(self.service.delete_workout(self.profile_id, workout_date))
        empty_workout = self.service.get_workout(self.profile_id, workout_date)
        self.assertFalse(empty_workout['completed'])
        self.assertEqual(empty_workout['exercises'], [])
        self.assertEqual(empty_workout['session'], {'active_seconds': 0, 'break_seconds': 0})
        self.assertFalse(self.service.delete_workout(self.profile_id, workout_date))

        with self.database.connection() as db:
            self.assertEqual(db.execute('SELECT COUNT(*) FROM workout_days').fetchone()[0], 0)
            self.assertEqual(db.execute('SELECT COUNT(*) FROM exercise_sets').fetchone()[0], 0)
            self.assertEqual(db.execute('SELECT COUNT(*) FROM workout_sessions').fetchone()[0], 0)


if __name__ == '__main__':
    unittest.main()
