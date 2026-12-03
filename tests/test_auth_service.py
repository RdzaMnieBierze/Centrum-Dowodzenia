from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from app.db.database import Database
from app.db.schema import DatabaseInitializer
from app.services.auth_service import AuthService


class AuthServiceTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = TemporaryDirectory()
        self.database = Database(Path(self.temp_dir.name) / "auth.sqlite3")
        DatabaseInitializer(self.database).run()
        self.service = AuthService(self.database)
        with self.database.connection() as db:
            self.profile_id = db.execute(
                "SELECT id FROM users WHERE username = 'Antek'"
            ).fetchone()["id"]

    def tearDown(self):
        self.temp_dir.cleanup()

    def test_password_hash_is_not_plaintext_and_can_be_verified(self):
        encoded = self.service.hash_password("bardzo-tajne-haslo")

        self.assertNotEqual(encoded, "bardzo-tajne-haslo")
        self.assertTrue(self.service.verify_password("bardzo-tajne-haslo", encoded))
        self.assertFalse(self.service.verify_password("inne-haslo", encoded))

    def test_login_creates_server_session_and_logout_revokes_it(self):
        self.service.create_account("antek.login", "bardzo-tajne-haslo", self.profile_id)

        session = self.service.authenticate("antek.login", "bardzo-tajne-haslo")
        self.assertIsNotNone(session)
        self.assertEqual(session["profile"]["username"], "Antek")
        self.assertIsNotNone(self.service.get_session(session["token"]))

        self.service.revoke_session(session["token"])
        self.assertIsNone(self.service.get_session(session["token"]))

    def test_wrong_password_does_not_create_session(self):
        self.service.create_account("antek.login", "bardzo-tajne-haslo", self.profile_id)

        self.assertIsNone(self.service.authenticate("antek.login", "zle-haslo"))

    def test_change_password_replaces_current_session_and_invalidates_old_sessions(self):
        self.service.create_account("antek.login", "bardzo-tajne-haslo", self.profile_id)
        old_session = self.service.authenticate("antek.login", "bardzo-tajne-haslo")

        new_session = self.service.change_password(
            old_session["token"],
            "bardzo-tajne-haslo",
            "jeszcze-bardziej-tajne",
        )

        self.assertIsNone(self.service.get_session(old_session["token"]))
        self.assertIsNotNone(self.service.get_session(new_session["token"]))
        self.assertIsNone(self.service.authenticate("antek.login", "bardzo-tajne-haslo"))
        self.assertIsNotNone(self.service.authenticate("antek.login", "jeszcze-bardziej-tajne"))

    def test_admin_reset_invalidates_sessions_and_accepts_new_password(self):
        self.service.create_account("antek.login", "bardzo-tajne-haslo", self.profile_id)
        old_session = self.service.authenticate("antek.login", "bardzo-tajne-haslo")

        self.service.reset_password("antek.login", "haslo-zresetowane")

        self.assertIsNone(self.service.get_session(old_session["token"]))
        self.assertIsNone(self.service.authenticate("antek.login", "bardzo-tajne-haslo"))
        self.assertIsNotNone(self.service.authenticate("antek.login", "haslo-zresetowane"))


if __name__ == "__main__":
    unittest.main()
