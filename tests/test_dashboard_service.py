from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from app.db.database import Database
from app.db.schema import DatabaseInitializer
from app.services.dashboard_service import DashboardService


class DashboardServiceTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = TemporaryDirectory()
        self.database = Database(Path(self.temp_dir.name) / 'dashboard.sqlite3')
        DatabaseInitializer(self.database).run()
        self.service = DashboardService(self.database)

    def tearDown(self):
        self.temp_dir.cleanup()

    def test_default_catalog_contains_car_care_and_colors(self):
        preferences = self.service.get_preferences()

        self.assertIn('car_care', preferences['order'])
        car = next(app for app in preferences['apps'] if app['id'] == 'car_care')
        self.assertFalse(car['enabled'])
        self.assertEqual(car['color'], 'blue')

    def test_partial_order_is_completed_with_missing_apps(self):
        preferences = self.service.save_order(['notes', 'car_care'])

        self.assertEqual(preferences['order'][:2], ['notes', 'car_care'])
        self.assertEqual(len(preferences['order']), len(preferences['default_order']))
        self.assertEqual(len(preferences['order']), len(set(preferences['order'])))
        dart = next(app for app in preferences['apps'] if app['id'] == 'darts')
        self.assertTrue(dart['enabled'])
        self.assertEqual(dart['icon'], 'target')

    def test_unknown_and_duplicate_apps_are_rejected(self):
        with self.assertRaises(ValueError):
            self.service.save_order(['not-an-app'])
        with self.assertRaises(ValueError):
            self.service.save_order(['notes', 'notes'])


if __name__ == '__main__':
    unittest.main()
