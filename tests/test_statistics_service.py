from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from app.db.database import Database
from app.db.schema import DatabaseInitializer
from app.models.schemas import AddExerciseSetRequest
from app.services.statistics_service import ExerciseStatsService
from app.services.workout_service import WorkoutService


class ExerciseStatsTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = TemporaryDirectory()
        self.database = Database(Path(self.temp_dir.name) / 'stats.sqlite3')
        DatabaseInitializer(self.database).run()
        self.workout_service = WorkoutService(self.database)
        self.stats_service = ExerciseStatsService(self.database)
        with self.database.connection() as db:
            profiles = db.execute(
                "SELECT id, username FROM users WHERE username IN ('Antek', 'Julka')"
            ).fetchall()
            profile_ids = {row['username']: row['id'] for row in profiles}
            exercises_by_profile = {}
            for username, profile_id in profile_ids.items():
                exercises_by_profile[username] = db.execute(
                    "SELECT id, tracking_type FROM exercises WHERE user_id = ? ORDER BY sort_order",
                    (profile_id,),
                ).fetchall()
        self.profile_ids = profile_ids
        self.exercise_ids = {
            username: {
                'reps': exercises[0]['id'],
                'duration': exercises[6]['id'],
                'distance_duration': exercises[9]['id'],
                'weighted_reps': exercises[11]['id'],
            }
            for username, exercises in exercises_by_profile.items()
        }

    def tearDown(self):
        self.temp_dir.cleanup()

    def add_set(self, profile_name, workout_date, exercise_type, **values):
        self.workout_service.add_set(
            self.profile_ids[profile_name],
            workout_date,
            AddExerciseSetRequest(exercise_id=self.exercise_ids[profile_name][exercise_type], **values),
        )

    def test_stats_are_profile_scoped_and_filtered(self):
        self.add_set('Antek', '2026-01-02', 'reps', repetitions=10)
        self.add_set('Antek', '2026-01-02', 'reps', repetitions=12)
        self.add_set('Antek', '2026-01-03', 'reps', repetitions=8)
        self.add_set('Julka', '2026-01-02', 'reps', repetitions=99)

        stats = self.stats_service.get_exercise_stats(
            self.profile_ids['Antek'],
            self.exercise_ids['Antek']['reps'],
            '2026-01-01',
            '2026-01-31',
        )

        self.assertEqual(stats['summary']['total_repetitions'], 30)
        self.assertEqual(stats['summary']['best_repetitions'], 12)
        self.assertEqual(stats['summary']['active_days'], 2)
        self.assertEqual(len(stats['entries']), 3)
        self.assertEqual([point['value'] for point in stats['points']], [12, 8])

    def test_stats_match_each_tracking_type(self):
        self.add_set('Antek', '2026-02-01', 'weighted_reps', repetitions=5, weight_kg=20)
        self.add_set('Antek', '2026-02-02', 'weighted_reps', repetitions=3, weight_kg=25)
        self.add_set('Antek', '2026-02-03', 'duration', duration_seconds=60)
        self.add_set('Antek', '2026-02-03', 'duration', duration_seconds=45)
        self.add_set('Antek', '2026-02-04', 'distance_duration', distance_km=5, duration_seconds=1800)
        self.add_set('Antek', '2026-02-05', 'distance_duration', distance_km=3, duration_seconds=1000)

        weighted = self.stats_service.get_exercise_stats(
            self.profile_ids['Antek'], self.exercise_ids['Antek']['weighted_reps']
        )
        duration = self.stats_service.get_exercise_stats(
            self.profile_ids['Antek'], self.exercise_ids['Antek']['duration']
        )
        distance = self.stats_service.get_exercise_stats(
            self.profile_ids['Antek'], self.exercise_ids['Antek']['distance_duration']
        )

        self.assertEqual(weighted['summary']['best_weight_kg'], 25)
        self.assertEqual(weighted['summary']['total_volume_kg'], 175)
        self.assertEqual(duration['summary']['total_duration_seconds'], 105)
        self.assertEqual(duration['summary']['best_duration_seconds'], 60)
        self.assertEqual(distance['summary']['total_distance_km'], 8)
        self.assertEqual(distance['summary']['total_duration_seconds'], 2800)


if __name__ == '__main__':
    unittest.main()
