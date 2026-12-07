from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from app.db.database import Database
from app.db.schema import DatabaseInitializer
from app.services.profile_service import ProfileService


class ProfileWeightTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = TemporaryDirectory()
        self.database = Database(Path(self.temp_dir.name) / 'profile.sqlite3')
        DatabaseInitializer(self.database).run()
        self.service = ProfileService(self.database)
        with self.database.connection() as db:
            self.profile_id = db.execute(
                "SELECT id FROM users WHERE username = 'Antek'"
            ).fetchone()['id']

    def tearDown(self):
        self.temp_dir.cleanup()

    def test_delete_weight_removes_existing_measurement_only(self):
        measurement_date = '2026-01-15'
        self.service.save_weight(self.profile_id, measurement_date, 80.5)

        self.assertTrue(self.service.delete_weight(self.profile_id, measurement_date))
        self.assertFalse(self.service.delete_weight(self.profile_id, measurement_date))
        summary = self.service.get_summary({'id': self.profile_id, 'username': 'Antek'})
        self.assertEqual(summary['weights'], [])


if __name__ == '__main__':
    unittest.main()
