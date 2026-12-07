from datetime import date

from app.db.database import Database


class ProfileService:
    def __init__(self, database: Database):
        self.database = database

    def get_summary(self, profile: dict):
        profile_id = profile["id"]
        with self.database.connection() as db:
            stats = db.execute(
                """
                SELECT
                    COUNT(DISTINCT CASE WHEN wd.completed = 1 THEN wd.id END) AS completed_days,
                    COALESCE(SUM(ws.active_seconds), 0) AS active_seconds,
                    COALESCE(SUM(ws.break_seconds), 0) AS break_seconds,
                    MAX(wd.workout_date) AS last_workout
                FROM workout_days wd
                LEFT JOIN workout_sessions ws ON ws.workout_day_id = wd.id
                WHERE wd.user_id = ?
                """,
                (profile_id,),
            ).fetchone()
            details = db.execute(
                "SELECT height_cm FROM profile_details WHERE user_id = ?",
                (profile_id,),
            ).fetchone()
            weights = db.execute(
                """
                SELECT measurement_date, weight_kg
                FROM weight_entries
                WHERE user_id = ?
                ORDER BY measurement_date DESC
                LIMIT 30
                """,
                (profile_id,),
            ).fetchall()

        return {
            "profile": profile,
            "stats": dict(stats),
            "height_cm": details["height_cm"] if details else None,
            "weights": [dict(row) for row in weights],
        }

    def save_weight(self, profile_id: int, measurement_date: str, weight_kg: float):
        self._validate_not_future(measurement_date)
        with self.database.connection() as db:
            db.execute(
                """
                INSERT INTO weight_entries (user_id, measurement_date, weight_kg)
                VALUES (?, ?, ?)
                ON CONFLICT(user_id, measurement_date)
                DO UPDATE SET weight_kg = excluded.weight_kg
                """,
                (profile_id, measurement_date, weight_kg),
            )
        return {"date": measurement_date, "weight_kg": weight_kg}

    def delete_weight(self, profile_id: int, measurement_date: str):
        self._validate_not_future(measurement_date)
        with self.database.connection() as db:
            result = db.execute(
                "DELETE FROM weight_entries WHERE user_id = ? AND measurement_date = ?",
                (profile_id, measurement_date),
            )
        return result.rowcount > 0

    def save_height(self, profile_id: int, height_cm: float):
        with self.database.connection() as db:
            db.execute(
                """
                INSERT INTO profile_details (user_id, height_cm)
                VALUES (?, ?)
                ON CONFLICT(user_id)
                DO UPDATE SET height_cm = excluded.height_cm,
                              updated_at = CURRENT_TIMESTAMP
                """,
                (profile_id, height_cm),
            )
        return {"height_cm": height_cm}

    @staticmethod
    def _validate_not_future(value: str):
        try:
            selected = date.fromisoformat(value)
        except ValueError as error:
            raise ValueError("Data musi mieć format YYYY-MM-DD") from error
        if selected > date.today():
            raise ValueError("Nie można zapisywać danych z przyszłości")
