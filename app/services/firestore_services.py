from __future__ import annotations

from datetime import date, datetime, timezone
from uuid import uuid4

from app.firebase import FirebaseContext, as_iso
from app.models.dashboard_catalog import DASHBOARD_APPS, DASHBOARD_DEFAULT_ORDER
from app.models.exercise_catalog import DEFAULT_EXERCISES, TRACKING_TYPES
from app.models.schemas import AddExerciseSetRequest, NoteBoardRequest, StickyNoteRequest
from app.services.dashboard_service import DashboardService
from app.services.statistics_service import ExerciseStatsService
from app.services.workout_service import WorkoutService


NOTE_COLORS = {
    "sun", "peach", "coral", "rose", "lavender",
    "violet", "sky", "mint", "lime", "cream",
}


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _value(snapshot, key, default=None):
    return (snapshot.to_dict() or {}).get(key, default)


class FirestoreUserService:
    def __init__(self, firebase: FirebaseContext):
        self.firebase = firebase
        self.ACTIVE_PROFILE_COOKIE = "active_profile_id"

    def list_workout_profiles(self):
        profiles = [self._profile(snapshot) for snapshot in self.firebase.household.collection("profiles").stream()]
        return sorted((profile for profile in profiles if profile.get("profile_type") == "athlete"), key=lambda item: item["id"])

    def get_workout_profile(self, profile_id: str | int):
        snapshot = self.firebase.profile(profile_id).get()
        if not snapshot.exists:
            return None
        profile = self._profile(snapshot)
        return profile if profile.get("profile_type") == "athlete" else None

    def get_active_profile(self, request):
        profiles = self.list_workout_profiles()
        return profiles[0] if profiles else None

    def get_exercises(self, profile_id: str | int):
        rows = []
        for snapshot in self.firebase.exercises(profile_id).stream():
            data = snapshot.to_dict() or {}
            rows.append({
                "id": data.get("id", snapshot.id),
                "name": data.get("name", snapshot.id),
                "tracking_type": data.get("tracking_type", "reps"),
                "sort_order": data.get("sort_order", 0),
            })
        rows.sort(key=lambda item: (item["sort_order"], str(item["id"])))
        return [{key: value for key, value in row.items() if key != "sort_order"} for row in rows]

    def create_exercise(self, profile_id: str | int, name: str, tracking_type: str):
        name = name.strip()
        if not name:
            raise ValueError("Nazwa ćwiczenia nie może być pusta")
        if tracking_type not in TRACKING_TYPES:
            raise ValueError("Nieprawidłowy rodzaj ćwiczenia")
        if self.get_workout_profile(profile_id) is None:
            raise ValueError("Nie znaleziono aktywnego profilu")
        if any(exercise["name"].casefold() == name.casefold() for exercise in self.get_exercises(profile_id)):
            raise ValueError("Takie ćwiczenie już istnieje")

        sort_orders = [
            int((snapshot.to_dict() or {}).get("sort_order", 0))
            for snapshot in self.firebase.exercises(profile_id).stream()
        ]
        exercise_id = uuid4().hex
        self.firebase.exercises(profile_id).document(exercise_id).set({
            "id": exercise_id,
            "name": name,
            "tracking_type": tracking_type,
            "sort_order": max(sort_orders, default=0) + 1,
            "created_at": _now(),
        })
        self.firebase.touch(profile_id, ["exercises"])
        return {"id": exercise_id, "name": name, "tracking_type": tracking_type}

    def select_profile(self, profile_id: str | int):
        return self.get_workout_profile(profile_id)

    def create_profile(self, username: str):
        username = username.strip()
        if not username:
            raise ValueError("Nazwa profilu nie może być pusta")
        profile_id = uuid4().hex
        self.firebase.profile(profile_id).set({
            "id": profile_id,
            "username": username,
            "profile_type": "athlete",
            "created_at": _now(),
        })
        for index, (name, tracking_type, order) in enumerate(DEFAULT_EXERCISES, start=1):
            exercise_id = str(index)
            self.firebase.exercises(profile_id).document(exercise_id).set({
                "id": exercise_id,
                "name": name,
                "tracking_type": tracking_type,
                "sort_order": order,
            })
        return {"id": profile_id, "username": username}

    @staticmethod
    def _profile(snapshot):
        data = snapshot.to_dict() or {}
        return {
            "id": data.get("id", snapshot.id),
            "username": data.get("username", snapshot.id),
            "profile_type": data.get("profile_type", "athlete"),
            "created_at": as_iso(data.get("created_at")),
        }


class FirestoreWorkoutService:
    def __init__(self, firebase: FirebaseContext, users: FirestoreUserService):
        self.firebase = firebase
        self.users = users

    def get_calendar(self, profile_id: str | int, year: int, month: int):
        start, end = WorkoutService._month_range(year, month)
        days = []
        for snapshot in self.firebase.workouts(profile_id).stream():
            if not start <= snapshot.id <= end:
                continue
            data = snapshot.to_dict() or {}
            set_count = sum(1 for _ in snapshot.reference.collection("sets").stream())
            days.append({
                "date": snapshot.id,
                "completed": bool(data.get("completed", False)),
                "set_count": set_count,
            })
        days.sort(key=lambda item: item["date"])
        return {"year": year, "month": month, "days": days}

    def get_workout(self, profile_id: str | int, workout_date: str):
        WorkoutService._parse_date(workout_date)
        return self._workout_response(profile_id, workout_date)

    def delete_workout(self, profile_id: str | int, workout_date: str):
        WorkoutService._validate_training_date(workout_date)
        day = self.firebase.workouts(profile_id).document(workout_date)
        snapshot = day.get()
        if not snapshot.exists:
            return False
        for set_snapshot in day.collection("sets").stream():
            set_snapshot.reference.delete()
        day.delete()
        self.firebase.touch(profile_id, ["workouts"])
        return True

    def add_set(self, profile_id: str | int, workout_date: str, body: AddExerciseSetRequest):
        WorkoutService._validate_training_date(workout_date)
        exercise = next((item for item in self.users.get_exercises(profile_id) if str(item["id"]) == str(body.exercise_id)), None)
        if exercise is None:
            raise ValueError("Nieprawidłowe ćwiczenie")
        values = WorkoutService._normalize_set_values(body, exercise["tracking_type"])
        day = self.firebase.workouts(profile_id).document(workout_date)
        day.set({
            "profile_id": str(profile_id),
            "workout_date": workout_date,
            "completed": False,
            "updated_at": _now(),
        }, merge=True)
        set_documents = [snapshot for snapshot in day.collection("sets").stream() if str(_value(snapshot, "exercise_id")) == str(body.exercise_id)]
        set_number = max([int(_value(snapshot, "set_number", 0)) for snapshot in set_documents] + [0]) + 1
        set_id = uuid4().hex
        day.collection("sets").document(set_id).set({
            "id": set_id,
            "exercise_id": str(body.exercise_id),
            "set_number": set_number,
            **values,
            "created_at": _now(),
            "updated_at": _now(),
        })
        self.firebase.touch(profile_id, ["workouts", "statistics"])
        return self._workout_response(profile_id, workout_date)

    def update_completion(self, profile_id: str | int, workout_date: str, completed: bool):
        WorkoutService._validate_training_date(workout_date)
        day = self.firebase.workouts(profile_id).document(workout_date)
        snapshot = day.get()
        if completed:
            if not snapshot.exists or not any(day.collection("sets").stream()):
                raise ValueError("Nie można odhaczyć dnia bez ćwiczeń")
        elif not snapshot.exists:
            return self._empty_workout(workout_date)
        day.set({"completed": completed, "updated_at": _now()}, merge=True)
        self.firebase.touch(profile_id, ["workouts", "profile"])
        return self._workout_response(profile_id, workout_date)

    def save_session(self, profile_id: str | int, workout_date: str, active_seconds: int, break_seconds: int):
        WorkoutService._validate_training_date(workout_date)
        day = self.firebase.workouts(profile_id).document(workout_date)
        day.set({
            "profile_id": str(profile_id),
            "workout_date": workout_date,
            "completed": False,
            "updated_at": _now(),
            "active_seconds": active_seconds,
            "break_seconds": break_seconds,
        }, merge=True)
        self.firebase.touch(profile_id, ["workouts", "profile"])
        return {"active_seconds": active_seconds, "break_seconds": break_seconds}

    def delete_set(self, profile_id: str | int, set_id: str | int):
        for day in self.firebase.workouts(profile_id).stream():
            reference = day.reference.collection("sets").document(str(set_id))
            if reference.get().exists:
                reference.delete()
                self.firebase.touch(profile_id, ["workouts", "statistics"])
                return True
        return False

    def _workout_response(self, profile_id: str | int, workout_date: str):
        day = self.firebase.workouts(profile_id).document(workout_date)
        snapshot = day.get()
        if not snapshot.exists:
            return self._empty_workout(workout_date)

        data = snapshot.to_dict() or {}
        exercise_map = {
            str(item["id"]): {**item, "sort_order": index}
            for index, item in enumerate(self.users.get_exercises(profile_id))
        }
        grouped = {}
        for set_snapshot in day.collection("sets").stream():
            set_data = set_snapshot.to_dict() or {}
            exercise_id = str(set_data.get("exercise_id"))
            exercise = exercise_map.get(exercise_id, {
                "id": exercise_id,
                "name": "Nieznane ćwiczenie",
                "tracking_type": "reps",
            })
            current = grouped.setdefault(exercise_id, {
                "exercise_id": exercise["id"],
                "name": exercise["name"],
                "tracking_type": exercise["tracking_type"],
                "sort_order": exercise.get("sort_order", 0),
                "sets": [],
            })
            current["sets"].append({
                "id": set_data.get("id", set_snapshot.id),
                "number": set_data.get("set_number", 0),
                "repetitions": set_data.get("repetitions"),
                "weight_kg": set_data.get("weight_kg"),
                "distance_km": set_data.get("distance_km"),
                "duration_seconds": set_data.get("duration_seconds"),
            })

        exercises = []
        for exercise in sorted(grouped.values(), key=lambda item: (item["sort_order"], str(item["exercise_id"]))):
            exercise.pop("sort_order", None)
            exercise["sets"].sort(key=lambda item: item["number"])
            exercises.append(exercise)
        return {
            "date": workout_date,
            "completed": bool(data.get("completed", False)),
            "exercises": exercises,
            "session": {
                "active_seconds": int(data.get("active_seconds", 0)),
                "break_seconds": int(data.get("break_seconds", 0)),
            },
        }

    @staticmethod
    def _empty_workout(workout_date: str):
        return {
            "date": workout_date,
            "completed": False,
            "exercises": [],
            "session": {"active_seconds": 0, "break_seconds": 0},
        }


class FirestoreProfileService:
    def __init__(self, firebase: FirebaseContext):
        self.firebase = firebase

    def get_summary(self, profile: dict):
        profile_id = profile["id"]
        profile_data = self.firebase.profile(profile_id).get().to_dict() or {}
        workouts = list(self.firebase.workouts(profile_id).stream())
        completed_days = 0
        active_seconds = 0
        break_seconds = 0
        last_workout = None
        for workout in workouts:
            data = workout.to_dict() or {}
            if data.get("completed"):
                completed_days += 1
            active_seconds += int(data.get("active_seconds", 0))
            break_seconds += int(data.get("break_seconds", 0))
            if workout.id and (last_workout is None or workout.id > last_workout):
                last_workout = workout.id

        weights = []
        for snapshot in self.firebase.profile(profile_id).collection("weights").stream():
            data = snapshot.to_dict() or {}
            weights.append({
                "measurement_date": data.get("measurement_date", snapshot.id),
                "weight_kg": data.get("weight_kg"),
            })
        weights.sort(key=lambda item: item["measurement_date"], reverse=True)
        return {
            "profile": profile,
            "stats": {
                "completed_days": completed_days,
                "active_seconds": active_seconds,
                "break_seconds": break_seconds,
                "last_workout": last_workout,
            },
            "height_cm": profile_data.get("height_cm"),
            "weights": weights[:30],
        }

    def save_weight(self, profile_id: str | int, measurement_date: str, weight_kg: float):
        self._validate_not_future(measurement_date)
        self.firebase.profile(profile_id).collection("weights").document(measurement_date).set({
            "measurement_date": measurement_date,
            "weight_kg": weight_kg,
            "updated_at": _now(),
        }, merge=True)
        self.firebase.touch(profile_id, ["profile"])
        return {"date": measurement_date, "weight_kg": weight_kg}

    def delete_weight(self, profile_id: str | int, measurement_date: str):
        self._validate_not_future(measurement_date)
        reference = self.firebase.profile(profile_id).collection("weights").document(measurement_date)
        if not reference.get().exists:
            return False
        reference.delete()
        self.firebase.touch(profile_id, ["profile"])
        return True

    def save_height(self, profile_id: str | int, height_cm: float):
        self.firebase.profile(profile_id).set({"height_cm": height_cm, "updated_at": _now()}, merge=True)
        self.firebase.touch(profile_id, ["profile"])
        return {"height_cm": height_cm}

    @staticmethod
    def _validate_not_future(value: str):
        try:
            selected = date.fromisoformat(value)
        except ValueError as error:
            raise ValueError("Data musi mieć format YYYY-MM-DD") from error
        if selected > date.today():
            raise ValueError("Nie można zapisywać danych z przyszłości")


class FirestoreNotesService:
    def __init__(self, firebase: FirebaseContext, users: FirestoreUserService):
        self.firebase = firebase
        self.users = users

    def get_overview(self, profile_id: str | int):
        scope = self._profile_scope(profile_id)
        boards = []
        for snapshot in self.firebase.household.collection("noteBoards").stream():
            data = snapshot.to_dict() or {}
            if data.get("access_scope") not in {"shared", scope}:
                continue
            board = self._board_response(snapshot)
            notes = [self._note_response(note) for note in snapshot.reference.collection("notes").stream()]
            notes.sort(key=lambda item: (item["due_date"] is None, item["due_date"] or "", item["updated_at"] or ""))
            board["notes"] = notes
            boards.append(board)
        boards.sort(key=lambda item: item["created_at"] or "", reverse=True)
        return {"boards": boards, "colors": sorted(NOTE_COLORS)}

    def create_board(self, profile_id: str | int, body: NoteBoardRequest):
        name = self._clean_required(body.name, "Nazwa tablicy nie może być pusta")
        scope = self._profile_scope(profile_id)
        self._validate_board_scope(scope, body.access_scope)
        board_id = uuid4().hex
        self.firebase.household.collection("noteBoards").document(board_id).set({
            "id": board_id,
            "name": name,
            "access_scope": body.access_scope,
            "created_by_profile_id": str(profile_id),
            "created_at": _now(),
        })
        self.firebase.touch(profile_id, ["notes"])
        return {"id": board_id, "name": name, "access_scope": body.access_scope, "created_at": _now(), "notes": []}

    def update_board(self, profile_id: str | int, board_id: str | int, body: NoteBoardRequest):
        name = self._clean_required(body.name, "Nazwa tablicy nie może być pusta")
        scope = self._profile_scope(profile_id)
        self._validate_board_scope(scope, body.access_scope)
        board = self._visible_board(profile_id, board_id)
        board.reference.set({"name": name, "access_scope": body.access_scope, "updated_at": _now()}, merge=True)
        self.firebase.touch(profile_id, ["notes"])
        return {"id": str(board.id), "name": name, "access_scope": body.access_scope}

    def delete_board(self, profile_id: str | int, board_id: str | int):
        board = self._visible_board(profile_id, board_id)
        for note in board.reference.collection("notes").stream():
            note.reference.delete()
        board.reference.delete()
        self.firebase.touch(profile_id, ["notes"])
        return True

    def create_note(self, profile_id: str | int, board_id: str | int, body: StickyNoteRequest):
        content = self._clean_required(body.content, "Treść karteczki nie może być pusta")
        due_date = self._parse_due_date(body.due_date)
        board = self._visible_board(profile_id, board_id)
        note_id = uuid4().hex
        board.reference.collection("notes").document(note_id).set({
            "id": note_id,
            "board_id": str(board.id),
            "content": content,
            "color": body.color,
            "due_date": due_date,
            "created_at": _now(),
            "updated_at": _now(),
        })
        self.firebase.touch(profile_id, ["notes"])
        return {
            "id": note_id,
            "board_id": str(board.id),
            "content": content,
            "color": body.color,
            "due_date": due_date,
            "created_at": _now(),
            "updated_at": _now(),
        }

    def update_note(self, profile_id: str | int, note_id: str | int, body: StickyNoteRequest):
        content = self._clean_required(body.content, "Treść karteczki nie może być pusta")
        due_date = self._parse_due_date(body.due_date)
        board, note = self._visible_note(profile_id, note_id)
        updated_at = _now()
        note.reference.set({"content": content, "color": body.color, "due_date": due_date, "updated_at": updated_at}, merge=True)
        self.firebase.touch(profile_id, ["notes"])
        return {
            "id": str(note.id),
            "board_id": str(board.id),
            "content": content,
            "color": body.color,
            "due_date": due_date,
            "created_at": _value(note, "created_at"),
            "updated_at": updated_at,
        }

    def delete_note(self, profile_id: str | int, note_id: str | int):
        _, note = self._visible_note(profile_id, note_id)
        note.reference.delete()
        self.firebase.touch(profile_id, ["notes"])
        return True

    def _profile_scope(self, profile_id):
        profile = self.users.get_workout_profile(profile_id)
        if profile is None:
            raise ValueError("Nie znaleziono aktywnego profilu")
        username = profile["username"].casefold()
        return username if username in {"antek", "julka"} else "shared"

    @staticmethod
    def _validate_board_scope(profile_scope: str, requested_scope: str):
        if requested_scope not in {"shared", profile_scope}:
            raise ValueError("Nie możesz utworzyć prywatnej tablicy drugiego profilu")

    def _visible_board(self, profile_id, board_id):
        scope = self._profile_scope(profile_id)
        reference = self.firebase.household.collection("noteBoards").document(str(board_id))
        snapshot = reference.get()
        data = snapshot.to_dict() or {}
        if not snapshot.exists or data.get("access_scope") not in {"shared", scope}:
            raise ValueError("Nie znaleziono dostępnej tablicy")
        return snapshot

    def _visible_note(self, profile_id, note_id):
        scope = self._profile_scope(profile_id)
        for board in self.firebase.household.collection("noteBoards").stream():
            board_data = board.to_dict() or {}
            if board_data.get("access_scope") not in {"shared", scope}:
                continue
            note = board.reference.collection("notes").document(str(note_id)).get()
            if note.exists:
                return board, note
        raise ValueError("Nie znaleziono dostępnej karteczki")

    @staticmethod
    def _parse_due_date(value: str | None):
        if value in (None, ""):
            return None
        try:
            return date.fromisoformat(value).isoformat()
        except ValueError as error:
            raise ValueError("Termin musi mieć format YYYY-MM-DD") from error

    @staticmethod
    def _clean_required(value: str, message: str):
        cleaned = value.strip()
        if not cleaned:
            raise ValueError(message)
        return cleaned

    @staticmethod
    def _board_response(snapshot):
        data = snapshot.to_dict() or {}
        return {
            "id": snapshot.id,
            "name": data.get("name", ""),
            "access_scope": data.get("access_scope", "shared"),
            "created_at": as_iso(data.get("created_at")),
            "notes": [],
        }

    @staticmethod
    def _note_response(snapshot):
        data = snapshot.to_dict() or {}
        return {
            "id": snapshot.id,
            "board_id": str(data.get("board_id", "")),
            "content": data.get("content", ""),
            "color": data.get("color", "sun"),
            "due_date": data.get("due_date"),
            "created_at": as_iso(data.get("created_at")),
            "updated_at": as_iso(data.get("updated_at")),
        }


class FirestoreDashboardService:
    def __init__(self, firebase: FirebaseContext):
        self.firebase = firebase

    def get_preferences(self, account_key: str, profile_id: str | int | None = None):
        snapshot = self.firebase.household.collection("dashboardPreferences").document(str(account_key)).get()
        order = (snapshot.to_dict() or {}).get("app_order") if snapshot.exists else None
        normalized = DashboardService._normalize_order(order or DASHBOARD_DEFAULT_ORDER)
        if not snapshot.exists or order != normalized:
            self._save_order(account_key, normalized, profile_id)
        return self._response(normalized)

    def save_order(self, order: list[str], account_key: str, profile_id: str | int | None = None):
        normalized = DashboardService._normalize_order(order)
        self._save_order(account_key, normalized, profile_id)
        return self._response(normalized)

    def _save_order(self, account_key: str, order: list[str], profile_id: str | int | None):
        self.firebase.household.collection("dashboardPreferences").document(str(account_key)).set({
            "app_order": order,
            "updated_at": _now(),
        }, merge=True)
        if profile_id is not None:
            self.firebase.touch(profile_id, ["dashboard"])

    @staticmethod
    def _response(order: list[str]):
        apps_by_id = {app["id"]: app for app in DASHBOARD_APPS}
        return {
            "apps": [apps_by_id[app_id] for app_id in order],
            "order": order,
            "default_order": DASHBOARD_DEFAULT_ORDER,
        }


class FirestoreExerciseStatsService:
    def __init__(self, firebase: FirebaseContext, users: FirestoreUserService):
        self.firebase = firebase
        self.users = users

    def get_exercise_stats(self, profile_id, exercise_id, from_date=None, to_date=None):
        start = ExerciseStatsService._parse_optional_date(from_date, "from_date")
        end = ExerciseStatsService._parse_optional_date(to_date, "to_date")
        if start and end and start > end:
            raise ValueError("Data początkowa nie może być późniejsza niż końcowa")
        exercise = next((item for item in self.users.get_exercises(profile_id) if str(item["id"]) == str(exercise_id)), None)
        if exercise is None:
            raise ValueError("Nie znaleziono ćwiczenia dla aktywnego profilu")

        rows = []
        for day in self.firebase.workouts(profile_id).stream():
            if start and day.id < start.isoformat():
                continue
            if end and day.id > end.isoformat():
                continue
            for snapshot in day.reference.collection("sets").stream():
                data = snapshot.to_dict() or {}
                if str(data.get("exercise_id")) != str(exercise_id):
                    continue
                rows.append({
                    "workout_date": day.id,
                    "set_number": data.get("set_number", 0),
                    "repetitions": data.get("repetitions"),
                    "weight_kg": data.get("weight_kg"),
                    "distance_km": data.get("distance_km"),
                    "duration_seconds": data.get("duration_seconds"),
                })
        rows.sort(key=lambda row: (row["workout_date"], row["set_number"]))
        tracking_type = exercise["tracking_type"]
        return {
            "exercise_id": exercise["id"],
            "exercise_name": exercise["name"],
            "tracking_type": tracking_type,
            "from_date": start.isoformat() if start else None,
            "to_date": end.isoformat() if end else None,
            "metric": ExerciseStatsService._metric(tracking_type),
            "metric_label": ExerciseStatsService._metric_label(tracking_type),
            "summary": ExerciseStatsService._summary(rows, tracking_type),
            "points": ExerciseStatsService._points(rows, tracking_type),
            "entries": [ExerciseStatsService._entry_response(row) for row in rows],
        }
