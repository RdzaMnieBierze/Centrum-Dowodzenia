import unittest
from unittest.mock import patch

from fastapi import Request

from app.services.firebase_auth_service import FirebaseAuthService


class _Snapshot:
    def __init__(self, data=None, exists=True):
        self._data = data or {}
        self.exists = exists

    def to_dict(self):
        return self._data


class _Reference:
    def __init__(self, data):
        self.data = data

    def get(self):
        return _Snapshot(self.data)


class _Firebase:
    def member(self, _uid):
        return _Reference({"profile_id": "2"})

    def profile(self, _profile_id):
        return _Reference({"username": "Antek"})


def _request():
    return Request({"type": "http", "headers": [(b"authorization", b"Bearer token")]})


class FirebaseAuthProviderTests(unittest.TestCase):
    def test_google_provider_is_required(self):
        self.assertTrue(FirebaseAuthService.is_google_token({"firebase": {"sign_in_provider": "google.com"}}))
        self.assertFalse(FirebaseAuthService.is_google_token({"firebase": {"sign_in_provider": "password"}}))
        self.assertFalse(FirebaseAuthService.is_google_token({}))

    @patch("firebase_admin.auth.verify_id_token")
    def test_non_google_token_is_rejected_before_whitelist_lookup(self, verify_id_token):
        verify_id_token.return_value = {
            "uid": "password-user",
            "firebase": {"sign_in_provider": "password"},
        }
        service = FirebaseAuthService(_Firebase())
        self.assertIsNone(service.get_session(_request()))

    @patch("firebase_admin.auth.verify_id_token")
    def test_google_token_uses_the_existing_uid_whitelist(self, verify_id_token):
        verify_id_token.return_value = {
            "uid": "google-user",
            "firebase": {"sign_in_provider": "google.com"},
        }
        session = FirebaseAuthService(_Firebase()).get_session(_request())
        self.assertEqual(session["profile"]["username"], "Antek")


if __name__ == "__main__":
    unittest.main()
