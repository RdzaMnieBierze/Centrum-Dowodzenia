import json

from .database import Database
from app.models.dashboard_catalog import DASHBOARD_DEFAULT_ORDER
from app.models.exercise_catalog import DEFAULT_EXERCISES


class DatabaseInitializer:
    def __init__(self, database: Database):
        self.database = database

    def run(self):
        with self.database.connection() as db:
            db.executescript(
                """
                CREATE TABLE IF NOT EXISTS users (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    username TEXT NOT NULL UNIQUE,
                    profile_type TEXT NOT NULL DEFAULT 'athlete',
                    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                );

                CREATE TABLE IF NOT EXISTS auth_accounts (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    username TEXT NOT NULL UNIQUE,
                    password_hash TEXT NOT NULL,
                    profile_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
                    is_active INTEGER NOT NULL DEFAULT 1,
                    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    last_login_at TEXT
                );

                CREATE TABLE IF NOT EXISTS auth_sessions (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    account_id INTEGER NOT NULL REFERENCES auth_accounts(id) ON DELETE CASCADE,
                    token_hash TEXT NOT NULL UNIQUE,
                    created_at TEXT NOT NULL,
                    expires_at TEXT NOT NULL,
                    last_seen_at TEXT NOT NULL,
                    revoked_at TEXT
                );

                CREATE TABLE IF NOT EXISTS exercises (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    name TEXT NOT NULL,
                    tracking_type TEXT NOT NULL DEFAULT 'reps',
                    sort_order INTEGER NOT NULL DEFAULT 0,
                    UNIQUE(user_id, name)
                );

                CREATE TABLE IF NOT EXISTS workout_days (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    workout_date TEXT NOT NULL,
                    completed INTEGER NOT NULL DEFAULT 0,
                    UNIQUE(user_id, workout_date)
                );

                CREATE TABLE IF NOT EXISTS workout_sets (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    workout_day_id INTEGER NOT NULL REFERENCES workout_days(id) ON DELETE CASCADE,
                    set_number INTEGER NOT NULL,
                    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                );

                CREATE TABLE IF NOT EXISTS set_repetitions (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    set_id INTEGER NOT NULL REFERENCES workout_sets(id) ON DELETE CASCADE,
                    exercise_id INTEGER NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
                    repetitions INTEGER NOT NULL CHECK(repetitions >= 0),
                    UNIQUE(set_id, exercise_id)
                );

                CREATE TABLE IF NOT EXISTS exercise_sets (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    workout_day_id INTEGER NOT NULL REFERENCES workout_days(id) ON DELETE CASCADE,
                    exercise_id INTEGER NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
                    set_number INTEGER NOT NULL,
                    repetitions INTEGER,
                    weight_kg REAL,
                    distance_km REAL,
                    duration_seconds INTEGER,
                    legacy_source_id INTEGER UNIQUE,
                    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                );

                CREATE TABLE IF NOT EXISTS workout_sessions (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    workout_day_id INTEGER NOT NULL UNIQUE REFERENCES workout_days(id) ON DELETE CASCADE,
                    active_seconds INTEGER NOT NULL DEFAULT 0 CHECK(active_seconds >= 0),
                    break_seconds INTEGER NOT NULL DEFAULT 0 CHECK(break_seconds >= 0),
                    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                );

                CREATE TABLE IF NOT EXISTS profile_details (
                    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
                    height_cm REAL,
                    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                );

                CREATE TABLE IF NOT EXISTS weight_entries (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    measurement_date TEXT NOT NULL,
                    weight_kg REAL NOT NULL CHECK(weight_kg > 0),
                    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    UNIQUE(user_id, measurement_date)
                );

                CREATE TABLE IF NOT EXISTS note_boards (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    name TEXT NOT NULL,
                    access_scope TEXT NOT NULL CHECK(access_scope IN ('antek', 'julka', 'shared')),
                    created_by_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                );

                CREATE TABLE IF NOT EXISTS sticky_notes (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    board_id INTEGER NOT NULL REFERENCES note_boards(id) ON DELETE CASCADE,
                    content TEXT NOT NULL,
                    color TEXT NOT NULL,
                    due_date TEXT,
                    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                );

                CREATE TABLE IF NOT EXISTS dashboard_preferences (
                    account_key TEXT PRIMARY KEY,
                    app_order TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS darts_guests (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS darts_matches (
                    id TEXT PRIMARY KEY,
                    payload TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS darts_training_sessions (
                    id TEXT PRIMARY KEY,
                    profile_id TEXT NOT NULL,
                    payload TEXT NOT NULL
                );

                """
            )
            self._migrate_existing_schema(db)
            self._migrate_legacy_sets(db)
            self._seed_profiles(db)
            db.execute(
                "INSERT OR IGNORE INTO dashboard_preferences (account_key, app_order) VALUES (?, ?)",
                ('development', json.dumps(DASHBOARD_DEFAULT_ORDER)),
            )

    def _migrate_existing_schema(self, db):
        user_columns = {row[1] for row in db.execute("PRAGMA table_info(users)").fetchall()}
        if "profile_type" not in user_columns:
            db.execute("ALTER TABLE users ADD COLUMN profile_type TEXT NOT NULL DEFAULT 'athlete'")

        exercise_columns = {row[1] for row in db.execute("PRAGMA table_info(exercises)").fetchall()}
        if "tracking_type" not in exercise_columns:
            db.execute("ALTER TABLE exercises ADD COLUMN tracking_type TEXT NOT NULL DEFAULT 'reps'")

        db.execute("UPDATE users SET profile_type = 'viewer' WHERE username = ?", ("Mój profil",))
        db.execute(
            "UPDATE users SET profile_type = 'athlete' WHERE username IN (?, ?)",
            ("Antek", "Julka"),
        )

    def _seed_profiles(self, db):
        db.execute(
            "INSERT OR IGNORE INTO users (id, username, profile_type) VALUES (?, ?, ?)",
            (1, "Mój profil", "viewer"),
        )
        for username in ("Antek", "Julka"):
            db.execute(
                "INSERT OR IGNORE INTO users (username, profile_type) VALUES (?, ?)",
                (username, "athlete"),
            )

        athlete_ids = db.execute(
            "SELECT id FROM users WHERE profile_type = 'athlete'"
        ).fetchall()
        for row in athlete_ids:
            self._seed_exercises(db, row["id"])

    @staticmethod
    def _seed_exercises(db, user_id: int):
        for name, tracking_type, order in DEFAULT_EXERCISES:
            db.execute(
                """
                INSERT OR IGNORE INTO exercises (user_id, name, tracking_type, sort_order)
                VALUES (?, ?, ?, ?)
                """,
                (user_id, name, tracking_type, order),
            )

    @staticmethod
    def _migrate_legacy_sets(db):
        legacy_rows = db.execute(
            """
            SELECT sr.id AS source_id, ws.workout_day_id, sr.exercise_id, sr.repetitions
            FROM set_repetitions sr
            JOIN workout_sets ws ON ws.id = sr.set_id
            WHERE NOT EXISTS (
                SELECT 1 FROM exercise_sets es WHERE es.legacy_source_id = sr.id
            )
            ORDER BY ws.workout_day_id, sr.exercise_id, ws.set_number, sr.id
            """
        ).fetchall()
        for row in legacy_rows:
            next_number = db.execute(
                """
                SELECT COALESCE(MAX(set_number), 0) + 1
                FROM exercise_sets
                WHERE workout_day_id = ? AND exercise_id = ?
                """,
                (row["workout_day_id"], row["exercise_id"]),
            ).fetchone()[0]
            db.execute(
                """
                INSERT OR IGNORE INTO exercise_sets
                    (workout_day_id, exercise_id, set_number, repetitions, legacy_source_id)
                VALUES (?, ?, ?, ?, ?)
                """,
                (
                    row["workout_day_id"],
                    row["exercise_id"],
                    next_number,
                    row["repetitions"],
                    row["source_id"],
                ),
            )
