import calendar
from datetime import date

from app.db.database import Database
from app.models.schemas import AddExerciseSetRequest


class WorkoutService:
    def __init__(self, database: Database):
        self.database = database

    def get_calendar(self, profile_id: int, year: int, month: int):
        start, end = self._month_range(year, month)
        with self.database.connection() as db:
            rows = db.execute(
                """
                SELECT wd.workout_date, wd.completed, COUNT(es.id) AS set_count
                FROM workout_days wd
                LEFT JOIN exercise_sets es ON es.workout_day_id = wd.id
                WHERE wd.user_id = ? AND wd.workout_date BETWEEN ? AND ?
                GROUP BY wd.id
                ORDER BY wd.workout_date
                """,
                (profile_id, start, end),
            ).fetchall()
        return {
            "year": year,
            "month": month,
            "days": [
                {
                    "date": row["workout_date"],
                    "completed": bool(row["completed"]),
                    "set_count": row["set_count"],
                }
                for row in rows
            ],
        }

    def get_workout(self, profile_id: int, workout_date: str):
        self._parse_date(workout_date)
        with self.database.connection() as db:
            return self._workout_response(db, workout_date, profile_id)

    def delete_workout(self, profile_id: int, workout_date: str):
        self._validate_training_date(workout_date)
        with self.database.connection() as db:
            deleted = db.execute(
                "DELETE FROM workout_days WHERE user_id = ? AND workout_date = ?",
                (profile_id, workout_date),
            ).rowcount
        return bool(deleted)

    def add_set(self, profile_id: int, workout_date: str, body: AddExerciseSetRequest):
        self._validate_training_date(workout_date)
        with self.database.connection() as db:
            exercise = db.execute(
                """
                SELECT id, tracking_type
                FROM exercises
                WHERE id = ? AND user_id = ?
                """,
                (body.exercise_id, profile_id),
            ).fetchone()
            if exercise is None:
                raise ValueError("Nieprawidłowe ćwiczenie")

            values = self._normalize_set_values(body, exercise["tracking_type"])

            db.execute(
                "INSERT OR IGNORE INTO workout_days (user_id, workout_date) VALUES (?, ?)",
                (profile_id, workout_date),
            )
            day = db.execute(
                "SELECT id FROM workout_days WHERE user_id = ? AND workout_date = ?",
                (profile_id, workout_date),
            ).fetchone()
            next_number = db.execute(
                """
                SELECT COALESCE(MAX(set_number), 0) + 1
                FROM exercise_sets
                WHERE workout_day_id = ? AND exercise_id = ?
                """,
                (day["id"], body.exercise_id),
            ).fetchone()[0]
            db.execute(
                """
                INSERT INTO exercise_sets
                    (workout_day_id, exercise_id, set_number, repetitions, weight_kg, distance_km, duration_seconds)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    day["id"],
                    body.exercise_id,
                    next_number,
                    values["repetitions"],
                    values["weight_kg"],
                    values["distance_km"],
                    values["duration_seconds"],
                ),
            )
            return self._workout_response(db, workout_date, profile_id)

    @staticmethod
    def _normalize_set_values(body: AddExerciseSetRequest, tracking_type: str):
        if tracking_type == "reps":
            if not body.repetitions:
                raise ValueError("Wpisz liczbę powtórzeń")
            return {
                "repetitions": body.repetitions,
                "weight_kg": None,
                "distance_km": None,
                "duration_seconds": None,
            }
        if tracking_type == "duration":
            if not body.duration_seconds:
                raise ValueError("Wpisz czas ćwiczenia")
            return {
                "repetitions": None,
                "weight_kg": None,
                "distance_km": None,
                "duration_seconds": body.duration_seconds,
            }
        if tracking_type == "distance_duration":
            if not body.distance_km or not body.duration_seconds:
                raise ValueError("Wpisz dystans i czas")
            return {
                "repetitions": None,
                "weight_kg": None,
                "distance_km": body.distance_km,
                "duration_seconds": body.duration_seconds,
            }
        if tracking_type == "weighted_reps":
            if body.repetitions is None or body.weight_kg is None:
                raise ValueError("Wpisz ciężar i liczbę powtórzeń")
            return {
                "repetitions": body.repetitions,
                "weight_kg": body.weight_kg,
                "distance_km": None,
                "duration_seconds": None,
            }
        raise ValueError("Nieobsługiwany typ ćwiczenia")

    def update_completion(self, profile_id: int, workout_date: str, completed: bool):
        self._validate_training_date(workout_date)
        with self.database.connection() as db:
            day = db.execute(
                "SELECT id FROM workout_days WHERE user_id = ? AND workout_date = ?",
                (profile_id, workout_date),
            ).fetchone()
            if completed:
                if day is None:
                    raise ValueError("Nie można odhaczyć dnia bez ćwiczeń")
                exercise_count = db.execute(
                    "SELECT COUNT(*) FROM exercise_sets WHERE workout_day_id = ?",
                    (day["id"],),
                ).fetchone()[0]
                if exercise_count == 0:
                    raise ValueError("Nie można odhaczyć dnia bez ćwiczeń")
            elif day is None:
                return self._workout_response(db, workout_date, profile_id)
            db.execute(
                """
                INSERT INTO workout_days (user_id, workout_date, completed)
                VALUES (?, ?, ?)
                ON CONFLICT(user_id, workout_date)
                DO UPDATE SET completed = excluded.completed
                """,
                (profile_id, workout_date, int(completed)),
            )
            return self._workout_response(db, workout_date, profile_id)

    def save_session(self, profile_id: int, workout_date: str, active_seconds: int, break_seconds: int):
        self._validate_training_date(workout_date)
        with self.database.connection() as db:
            db.execute(
                "INSERT OR IGNORE INTO workout_days (user_id, workout_date) VALUES (?, ?)",
                (profile_id, workout_date),
            )
            day = db.execute(
                "SELECT id FROM workout_days WHERE user_id = ? AND workout_date = ?",
                (profile_id, workout_date),
            ).fetchone()
            db.execute(
                """
                INSERT INTO workout_sessions (workout_day_id, active_seconds, break_seconds)
                VALUES (?, ?, ?)
                ON CONFLICT(workout_day_id)
                DO UPDATE SET active_seconds = excluded.active_seconds,
                              break_seconds = excluded.break_seconds,
                              updated_at = CURRENT_TIMESTAMP
                """,
                (day["id"], active_seconds, break_seconds),
            )
            return {"active_seconds": active_seconds, "break_seconds": break_seconds}

    def delete_set(self, profile_id: int, set_id: int):
        with self.database.connection() as db:
            deleted = db.execute(
                """
                DELETE FROM exercise_sets
                WHERE id = ? AND workout_day_id IN (
                    SELECT id FROM workout_days WHERE user_id = ?
                )
                """,
                (set_id, profile_id),
            ).rowcount
        return bool(deleted)

    @staticmethod
    def _month_range(year: int, month: int):
        if month not in range(1, 13):
            raise ValueError("Nieprawidłowy miesiąc")
        try:
            first = date(year, month, 1)
        except ValueError as error:
            raise ValueError("Nieprawidłowy rok") from error
        last = date(year, month, calendar.monthrange(year, month)[1])
        return first.isoformat(), last.isoformat()

    @staticmethod
    def _parse_date(value: str):
        try:
            return date.fromisoformat(value)
        except ValueError as error:
            raise ValueError("Data musi mieć format YYYY-MM-DD") from error

    @classmethod
    def _validate_training_date(cls, value: str):
        selected = cls._parse_date(value)
        if selected > date.today():
            raise ValueError("Trening można zapisać tylko dzisiaj lub w dniu przeszłym")
        return selected

    @staticmethod
    def _workout_response(db, workout_date: str, profile_id: int):
        day = db.execute(
            "SELECT id, workout_date, completed FROM workout_days WHERE user_id = ? AND workout_date = ?",
            (profile_id, workout_date),
        ).fetchone()
        if not day:
            return {
                "date": workout_date,
                "completed": False,
                "exercises": [],
                "session": {"active_seconds": 0, "break_seconds": 0},
            }

        session = db.execute(
            "SELECT active_seconds, break_seconds FROM workout_sessions WHERE workout_day_id = ?",
            (day["id"],),
        ).fetchone()

        rows = db.execute(
            """
            SELECT es.id, es.set_number, es.repetitions, es.weight_kg,
                   es.distance_km, es.duration_seconds,
                   e.id AS exercise_id, e.name, e.tracking_type, e.sort_order
            FROM exercise_sets es
            JOIN exercises e ON e.id = es.exercise_id
            WHERE es.workout_day_id = ?
            ORDER BY e.sort_order, es.set_number
            """,
            (day["id"],),
        ).fetchall()

        exercises = {}
        for row in rows:
            current_exercise = exercises.setdefault(
                row["exercise_id"],
                {
                    "exercise_id": row["exercise_id"],
                    "name": row["name"],
                    "tracking_type": row["tracking_type"],
                    "sets": [],
                },
            )
            current_exercise["sets"].append(
                {
                    "id": row["id"],
                    "number": row["set_number"],
                    "repetitions": row["repetitions"],
                    "weight_kg": row["weight_kg"],
                    "distance_km": row["distance_km"],
                    "duration_seconds": row["duration_seconds"],
                }
            )

        return {
            "date": day["workout_date"],
            "completed": bool(day["completed"]),
            "exercises": list(exercises.values()),
            "session": {
                "active_seconds": session["active_seconds"] if session else 0,
                "break_seconds": session["break_seconds"] if session else 0,
            },
        }
