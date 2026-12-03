from datetime import date

from app.db.database import Database


class ExerciseStatsService:
    def __init__(self, database: Database):
        self.database = database

    def get_exercise_stats(
        self,
        profile_id: int,
        exercise_id: int,
        from_date: str | None = None,
        to_date: str | None = None,
    ):
        start = self._parse_optional_date(from_date, 'from_date')
        end = self._parse_optional_date(to_date, 'to_date')
        if start and end and start > end:
            raise ValueError('Data początkowa nie może być późniejsza niż końcowa')

        with self.database.connection() as db:
            exercise = db.execute(
                """
                SELECT id, name, tracking_type
                FROM exercises
                WHERE id = ? AND user_id = ?
                """,
                (exercise_id, profile_id),
            ).fetchone()
            if exercise is None:
                raise ValueError('Nie znaleziono ćwiczenia dla aktywnego profilu')

            conditions = ['wd.user_id = ?', 'es.exercise_id = ?']
            params: list[object] = [profile_id, exercise_id]
            if start:
                conditions.append('wd.workout_date >= ?')
                params.append(start.isoformat())
            if end:
                conditions.append('wd.workout_date <= ?')
                params.append(end.isoformat())

            rows = db.execute(
                f"""
                SELECT wd.workout_date, es.set_number, es.repetitions,
                       es.weight_kg, es.distance_km, es.duration_seconds
                FROM exercise_sets es
                JOIN workout_days wd ON wd.id = es.workout_day_id
                WHERE {' AND '.join(conditions)}
                ORDER BY wd.workout_date, es.set_number
                """,
                params,
            ).fetchall()

        tracking_type = exercise['tracking_type']
        entries = [self._entry_response(row) for row in rows]
        return {
            'exercise_id': exercise['id'],
            'exercise_name': exercise['name'],
            'tracking_type': tracking_type,
            'from_date': start.isoformat() if start else None,
            'to_date': end.isoformat() if end else None,
            'metric': self._metric(tracking_type),
            'metric_label': self._metric_label(tracking_type),
            'summary': self._summary(rows, tracking_type),
            'points': self._points(rows, tracking_type),
            'entries': entries,
        }

    @staticmethod
    def _parse_optional_date(value: str | None, field_name: str):
        if not value:
            return None
        try:
            return date.fromisoformat(value)
        except ValueError as error:
            raise ValueError(f'{field_name} musi mieć format YYYY-MM-DD') from error

    @staticmethod
    def _metric(tracking_type: str):
        return {
            'reps': 'repetitions',
            'weighted_reps': 'weight_kg',
            'duration': 'duration_seconds',
            'distance_duration': 'distance_km',
        }[tracking_type]

    @staticmethod
    def _metric_label(tracking_type: str):
        return {
            'reps': 'Maks. powtórzeń',
            'weighted_reps': 'Maks. ciężar (kg)',
            'duration': 'Najdłuższy czas',
            'distance_duration': 'Dystans (km)',
        }[tracking_type]

    @classmethod
    def _summary(cls, rows, tracking_type: str):
        repetitions = [row['repetitions'] for row in rows if row['repetitions'] is not None]
        weights = [row['weight_kg'] for row in rows if row['weight_kg'] is not None]
        distances = [row['distance_km'] for row in rows if row['distance_km'] is not None]
        durations = [row['duration_seconds'] for row in rows if row['duration_seconds'] is not None]
        volume = sum(
            (row['weight_kg'] or 0) * (row['repetitions'] or 0)
            for row in rows
            if row['weight_kg'] is not None and row['repetitions'] is not None
        )
        return {
            'total_sets': len(rows),
            'active_days': len({row['workout_date'] for row in rows}),
            'total_repetitions': sum(repetitions),
            'best_repetitions': max(repetitions) if repetitions else None,
            'best_weight_kg': max(weights) if weights else None,
            'total_volume_kg': cls._round(volume) if weights else None,
            'total_distance_km': cls._round(sum(distances)) if distances else None,
            'best_distance_km': cls._round(max(distances)) if distances else None,
            'total_duration_seconds': sum(durations),
            'best_duration_seconds': max(durations) if durations else None,
            'tracking_type': tracking_type,
        }

    @classmethod
    def _points(cls, rows, tracking_type: str):
        by_date: dict[str, list] = {}
        for row in rows:
            by_date.setdefault(row['workout_date'], []).append(row)

        points = []
        for workout_date, day_rows in by_date.items():
            if tracking_type == 'reps':
                value = max(row['repetitions'] or 0 for row in day_rows)
            elif tracking_type == 'weighted_reps':
                value = max(row['weight_kg'] or 0 for row in day_rows)
            elif tracking_type == 'duration':
                value = max(row['duration_seconds'] or 0 for row in day_rows)
            else:
                value = sum(row['distance_km'] or 0 for row in day_rows)
            points.append({'date': workout_date, 'value': cls._round(value)})
        return points

    @staticmethod
    def _entry_response(row):
        return {
            'date': row['workout_date'],
            'set_number': row['set_number'],
            'repetitions': row['repetitions'],
            'weight_kg': row['weight_kg'],
            'distance_km': row['distance_km'],
            'duration_seconds': row['duration_seconds'],
        }

    @staticmethod
    def _round(value):
        return round(float(value), 2)
