import sqlite3

from fastapi import Request

from app.db.database import Database
from app.models.exercise_catalog import DEFAULT_EXERCISES


class UserService:
    ACTIVE_PROFILE_COOKIE = "active_profile_id"

    def __init__(self, database: Database):
        self.database = database

    def list_workout_profiles(self):
        with self.database.connection() as db:
            rows = db.execute(
                """
                SELECT id, username, created_at
                FROM users
                WHERE profile_type = 'athlete'
                ORDER BY id
                """
            ).fetchall()
        return [dict(row) for row in rows]

    def get_workout_profile(self, profile_id: int):
        with self.database.connection() as db:
            row = db.execute(
                """
                SELECT id, username, created_at
                FROM users
                WHERE id = ? AND profile_type = 'athlete'
                """,
                (profile_id,),
            ).fetchone()
        return dict(row) if row else None

    def get_active_profile(self, request: Request):
        selected_id = self._cookie_profile_id(request)
        with self.database.connection() as db:
            profile = None
            if selected_id is not None:
                profile = db.execute(
                    """
                    SELECT id, username, created_at
                    FROM users
                    WHERE id = ? AND profile_type = 'athlete'
                    """,
                    (selected_id,),
                ).fetchone()
            if profile is None:
                profile = db.execute(
                    """
                    SELECT id, username, created_at
                    FROM users
                    WHERE profile_type = 'athlete'
                    ORDER BY id
                    LIMIT 1
                    """
                ).fetchone()
        return dict(profile)

    def get_exercises(self, profile_id: int):
        with self.database.connection() as db:
            rows = db.execute(
                """
                SELECT id, name, tracking_type
                FROM exercises
                WHERE user_id = ?
                ORDER BY sort_order, id
                """,
                (profile_id,),
            ).fetchall()
        return [dict(row) for row in rows]

    def select_profile(self, profile_id: int):
        with self.database.connection() as db:
            profile = db.execute(
                """
                SELECT id, username, created_at
                FROM users
                WHERE id = ? AND profile_type = 'athlete'
                """,
                (profile_id,),
            ).fetchone()
        return dict(profile) if profile else None

    def create_profile(self, username: str):
        username = username.strip()
        if not username:
            raise ValueError("Nazwa profilu nie może być pusta")
        try:
            with self.database.connection() as db:
                cursor = db.execute(
                    "INSERT INTO users (username, profile_type) VALUES (?, 'athlete')",
                    (username,),
                )
                profile_id = cursor.lastrowid
                self._seed_exercises(db, profile_id)
        except sqlite3.IntegrityError as error:
            raise ValueError("Taki profil już istnieje") from error
        return {"id": profile_id, "username": username}

    @staticmethod
    def _cookie_profile_id(request: Request):
        try:
            return int(request.cookies.get(UserService.ACTIVE_PROFILE_COOKIE, ""))
        except ValueError:
            return None

    @staticmethod
    def _seed_exercises(db, profile_id: int):
        for name, tracking_type, order in DEFAULT_EXERCISES:
            db.execute(
                """
                INSERT OR IGNORE INTO exercises (user_id, name, tracking_type, sort_order)
                VALUES (?, ?, ?, ?)
                """,
                (profile_id, name, tracking_type, order),
            )
