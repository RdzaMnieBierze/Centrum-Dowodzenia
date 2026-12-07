import os
import unittest
from datetime import datetime, timezone
from unittest.mock import patch

from app.config import Settings
from app.firebase import as_iso
from app.services.firestore_services import FirestoreDashboardService, FirestoreNotesService, FirestoreProfileService


class _Snapshot:
    def __init__(self, data=None, exists=True):
        self._data = data or {}
        self.exists = exists
        self.id = "main"

    def to_dict(self):
        return self._data


class _Reference:
    def __init__(self):
        self.saved = None
        self.exists = False
        self.deleted = False

    def collection(self, _name):
        return self

    def document(self, _name):
        return self

    def get(self):
        return _Snapshot(exists=self.exists)

    def set(self, data, merge=False):
        self.saved = (data, merge)

    def delete(self):
        self.deleted = True


class _Firebase:
    def __init__(self):
        self.household = _Reference()
        self.touched = []

    def profile(self, _profile_id):
        return self.household

    def touch(self, profile_id, resources, updated_by=None):
        self.touched.append((profile_id, resources, updated_by))


class FirestoreFoundationTests(unittest.TestCase):
    def test_firestore_settings_read_cloud_environment(self):
        with patch.dict(os.environ, {
            "STORAGE_BACKEND": "firestore",
            "AUTH_PROVIDER": "firebase",
            "AUTH_ENABLED": "1",
            "FIREBASE_PROJECT_ID": "centrum-test",
            "FIREBASE_HOUSEHOLD_ID": "home",
            "CORS_ORIGINS": "https://example.test, http://localhost:5173/",
        }, clear=False):
            settings = Settings.from_environment()

        self.assertEqual(settings.storage_backend, "firestore")
        self.assertEqual(settings.auth_provider, "firebase")
        self.assertEqual(settings.cors_origins, ("https://example.test", "http://localhost:5173"))

    def test_dashboard_defaults_are_saved_for_a_firebase_user(self):
        firebase = _Firebase()
        service = FirestoreDashboardService(firebase)

        preferences = service.get_preferences("firebase-uid", "antek")

        self.assertEqual(preferences["order"], preferences["default_order"])
        self.assertEqual(firebase.touched[0][0], "antek")

    def test_board_scope_rejects_the_other_private_profile(self):
        with self.assertRaises(ValueError):
            FirestoreNotesService._validate_board_scope("antek", "julka")

    def test_firestore_timestamp_is_serialized_for_api_responses(self):
        timestamp = datetime(2026, 12, 7, 12, 0, tzinfo=timezone.utc)
        self.assertEqual(as_iso(timestamp), "2026-12-07T12:00:00+00:00")

    def test_firestore_weight_delete_removes_existing_measurement(self):
        firebase = _Firebase()
        firebase.household.exists = True
        service = FirestoreProfileService(firebase)

        self.assertTrue(service.delete_weight("2", "2026-01-15"))
        self.assertTrue(firebase.household.deleted)
        self.assertEqual(firebase.touched[0][:2], ("2", ["profile"]))


if __name__ == "__main__":
    unittest.main()
