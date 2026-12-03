import base64
import hashlib
import hmac
import secrets
import sqlite3
from datetime import datetime, timedelta, timezone

from app.config import settings
from app.db.database import Database


PASSWORD_ALGORITHM = "pbkdf2_sha256"
PASSWORD_ITERATIONS = 310_000


class AuthService:
    def __init__(self, database: Database):
        self.database = database

    def create_account(self, username: str, password: str, profile_id: int):
        username = username.strip()
        if not username:
            raise ValueError("Nazwa konta nie może być pusta")
        self._validate_password(password)

        with self.database.connection() as db:
            profile = db.execute(
                "SELECT id, username FROM users WHERE id = ? AND profile_type = 'athlete'",
                (profile_id,),
            ).fetchone()
            if profile is None:
                raise ValueError("Nie znaleziono profilu treningowego")
            try:
                db.execute(
                    """
                    INSERT INTO auth_accounts (username, password_hash, profile_id)
                    VALUES (?, ?, ?)
                    """,
                    (username, self.hash_password(password), profile_id),
                )
            except sqlite3.IntegrityError as error:
                raise ValueError("Konto albo profil ma już przypisane logowanie") from error

        return {"username": username, "profile": dict(profile)}

    def authenticate(self, username: str, password: str):
        with self.database.connection() as db:
            account = db.execute(
                """
                SELECT aa.id, aa.username, aa.password_hash, aa.profile_id,
                       u.username AS profile_username
                FROM auth_accounts aa
                JOIN users u ON u.id = aa.profile_id
                WHERE aa.username = ? AND aa.is_active = 1
                """,
                (username.strip(),),
            ).fetchone()
            if account is None or not self.verify_password(password, account["password_hash"]):
                return None

            raw_token = secrets.token_urlsafe(32)
            now = datetime.now(timezone.utc)
            expires_at = now + timedelta(seconds=settings.session_ttl_seconds)
            db.execute(
                """
                INSERT INTO auth_sessions
                    (account_id, token_hash, created_at, expires_at, last_seen_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                (
                    account["id"],
                    self._hash_session_token(raw_token),
                    self._timestamp(now),
                    self._timestamp(expires_at),
                    self._timestamp(now),
                ),
            )
            db.execute(
                "UPDATE auth_accounts SET last_login_at = ? WHERE id = ?",
                (self._timestamp(now), account["id"]),
            )

        return {
            "token": raw_token,
            "expires_at": self._timestamp(expires_at),
            "account_id": account["id"],
            "username": account["username"],
            "profile": {
                "id": account["profile_id"],
                "username": account["profile_username"],
            },
        }

    def change_password(self, raw_token: str | None, current_password: str, new_password: str):
        self._validate_password(new_password)
        if current_password == new_password:
            raise ValueError("Nowe hasło musi różnić się od obecnego")
        if not raw_token:
            raise ValueError("Sesja wygasła. Zaloguj się ponownie")

        now = datetime.now(timezone.utc)
        with self.database.connection() as db:
            account = db.execute(
                """
                SELECT s.account_id, aa.username, aa.password_hash, aa.profile_id,
                       u.username AS profile_username
                FROM auth_sessions s
                JOIN auth_accounts aa ON aa.id = s.account_id
                JOIN users u ON u.id = aa.profile_id
                WHERE s.token_hash = ?
                  AND s.revoked_at IS NULL
                  AND aa.is_active = 1
                  AND s.expires_at > ?
                """,
                (self._hash_session_token(raw_token), self._timestamp(now)),
            ).fetchone()
            if account is None:
                raise ValueError("Sesja wygasła. Zaloguj się ponownie")
            if not self.verify_password(current_password, account["password_hash"]):
                raise ValueError("Obecne hasło jest nieprawidłowe")

            db.execute(
                "UPDATE auth_accounts SET password_hash = ? WHERE id = ?",
                (self.hash_password(new_password), account["account_id"]),
            )
            db.execute(
                "UPDATE auth_sessions SET revoked_at = ? WHERE account_id = ? AND revoked_at IS NULL",
                (self._timestamp(now), account["account_id"]),
            )
            new_token = secrets.token_urlsafe(32)
            expires_at = now + timedelta(seconds=settings.session_ttl_seconds)
            db.execute(
                """
                INSERT INTO auth_sessions
                    (account_id, token_hash, created_at, expires_at, last_seen_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                (
                    account["account_id"],
                    self._hash_session_token(new_token),
                    self._timestamp(now),
                    self._timestamp(expires_at),
                    self._timestamp(now),
                ),
            )

        return {
            "token": new_token,
            "expires_at": self._timestamp(expires_at),
            "account_id": account["account_id"],
            "username": account["username"],
            "profile": {
                "id": account["profile_id"],
                "username": account["profile_username"],
            },
        }

    def reset_password(self, username: str, new_password: str):
        self._validate_password(new_password)
        with self.database.connection() as db:
            account = db.execute(
                "SELECT id FROM auth_accounts WHERE username = ? AND is_active = 1",
                (username.strip(),),
            ).fetchone()
            if account is None:
                raise ValueError("Nie znaleziono aktywnego konta")
            now = self._timestamp(datetime.now(timezone.utc))
            db.execute(
                "UPDATE auth_accounts SET password_hash = ?, last_login_at = NULL WHERE id = ?",
                (self.hash_password(new_password), account["id"]),
            )
            db.execute(
                "UPDATE auth_sessions SET revoked_at = ? WHERE account_id = ? AND revoked_at IS NULL",
                (now, account["id"]),
            )
        return {"username": username.strip(), "revoked_sessions": True}

    def get_session(self, raw_token: str | None):
        if not raw_token:
            return None
        now = datetime.now(timezone.utc)
        with self.database.connection() as db:
            session = db.execute(
                """
                SELECT s.id, s.account_id, s.expires_at,
                       aa.username AS account_username, aa.profile_id,
                       u.username AS profile_username
                FROM auth_sessions s
                JOIN auth_accounts aa ON aa.id = s.account_id
                JOIN users u ON u.id = aa.profile_id
                WHERE s.token_hash = ?
                  AND s.revoked_at IS NULL
                  AND aa.is_active = 1
                  AND s.expires_at > ?
                """,
                (self._hash_session_token(raw_token), self._timestamp(now)),
            ).fetchone()
            if session is None:
                return None
            db.execute(
                "UPDATE auth_sessions SET last_seen_at = ? WHERE id = ?",
                (self._timestamp(now), session["id"]),
            )

        return {
            "account_id": session["account_id"],
            "account_username": session["account_username"],
            "profile_id": session["profile_id"],
            "profile": {
                "id": session["profile_id"],
                "username": session["profile_username"],
            },
            "expires_at": session["expires_at"],
        }

    def revoke_session(self, raw_token: str | None):
        if not raw_token:
            return
        with self.database.connection() as db:
            db.execute(
                """
                UPDATE auth_sessions
                SET revoked_at = ?
                WHERE token_hash = ? AND revoked_at IS NULL
                """,
                (self._timestamp(datetime.now(timezone.utc)), self._hash_session_token(raw_token)),
            )

    @staticmethod
    def hash_password(password: str) -> str:
        salt = secrets.token_bytes(16)
        digest = hashlib.pbkdf2_hmac(
            "sha256",
            password.encode("utf-8"),
            salt,
            PASSWORD_ITERATIONS,
        )
        encode = lambda value: base64.b64encode(value).decode("ascii")
        return f"{PASSWORD_ALGORITHM}${PASSWORD_ITERATIONS}${encode(salt)}${encode(digest)}"

    @staticmethod
    def _validate_password(password: str):
        if len(password) < 10:
            raise ValueError("Hasło musi mieć co najmniej 10 znaków")

    @staticmethod
    def verify_password(password: str, encoded_hash: str) -> bool:
        try:
            algorithm, iterations, salt, expected = encoded_hash.split("$", 3)
            if algorithm != PASSWORD_ALGORITHM:
                return False
            digest = hashlib.pbkdf2_hmac(
                "sha256",
                password.encode("utf-8"),
                base64.b64decode(salt),
                int(iterations),
            )
            return hmac.compare_digest(base64.b64encode(digest).decode("ascii"), expected)
        except (ValueError, TypeError):
            return False

    @staticmethod
    def _timestamp(value: datetime) -> str:
        return value.astimezone(timezone.utc).isoformat(timespec="seconds")

    @staticmethod
    def _hash_session_token(raw_token: str) -> str:
        value = f"{settings.session_hash_pepper}{raw_token}".encode("utf-8")
        return hashlib.sha256(value).hexdigest()
