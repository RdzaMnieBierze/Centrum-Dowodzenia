"""Migrate the local SQLite data into the Firestore household model.

Passwords are intentionally not migrated. Create the two Firebase Authentication
users in the Firebase console, then run this script with their UID mappings.
"""

from __future__ import annotations

import argparse
import json
import os
import sqlite3
import sys
from pathlib import Path


PROJECT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_ROOT))


class BatchWriter:
    def __init__(self, client):
        self.client = client
        self.batch = client.batch()
        self.count = 0
        self.commits = 0

    def set(self, reference, data, merge=False):
        self.batch.set(reference, data, merge=merge)
        self._count()

    def _count(self):
        self.count += 1
        if self.count >= 400:
            self.flush()

    def flush(self):
        if not self.count:
            return
        self.batch.commit()
        self.batch = self.client.batch()
        self.commits += 1
        self.count = 0

    def finish(self):
        self.flush()


def parse_args():
    parser = argparse.ArgumentParser(description="Migrate Centrum Dowodzenia SQLite data to Firestore")
    parser.add_argument("--sqlite", type=Path, default=PROJECT_ROOT / "workouts.sqlite3")
    parser.add_argument("--household-id", required=True)
    parser.add_argument(
        "--member",
        action="append",
        required=True,
        metavar="FIREBASE_UID=PROFILE_NAME",
        help="Mapping, for example --member abc123=Antek --member xyz789=Julka",
    )
    parser.add_argument("--project-id")
    parser.add_argument("--service-account", type=Path)
    return parser.parse_args()


def parse_members(values):
    members = {}
    for value in values:
        uid, separator, profile_name = value.partition("=")
        if not separator or not uid.strip() or not profile_name.strip():
            raise SystemExit(f"Nieprawidłowe --member: {value}. Użyj FIREBASE_UID=PROFILE_NAME")
        members[profile_name.strip().casefold()] = uid.strip()
    return members


def main():
    args = parse_args()
    members = parse_members(args.member)
    os.environ["STORAGE_BACKEND"] = "firestore"
    os.environ["AUTH_PROVIDER"] = "firebase"
    os.environ["AUTH_ENABLED"] = "1"
    os.environ["FIREBASE_HOUSEHOLD_ID"] = args.household_id
    if args.project_id:
        os.environ["FIREBASE_PROJECT_ID"] = args.project_id
    if args.service_account:
        os.environ["GOOGLE_APPLICATION_CREDENTIALS"] = str(args.service_account.resolve())

    from app.firebase import FirebaseContext

    if not args.sqlite.exists():
        raise SystemExit(f"Nie znaleziono bazy SQLite: {args.sqlite}")

    firebase = FirebaseContext()
    writer = BatchWriter(firebase.firestore)
    connection = sqlite3.connect(args.sqlite)
    connection.row_factory = sqlite3.Row
    try:
        migrate_profiles(connection, firebase, writer, members)
        migrate_notes(connection, firebase, writer)
        migrate_dashboard(connection, firebase, writer, members)
        migrate_members(connection, firebase, writer, members)
    finally:
        connection.close()
    writer.finish()
    print(f"Migracja zakończona. Operacje Firestore: {writer.commits} commitów batch.")
    print("Hasła nie zostały migrowane — użytkowników Firebase utwórz w Authentication.")


def migrate_profiles(connection, firebase, writer, members):
    profiles = connection.execute(
        "SELECT id, username, profile_type, created_at FROM users WHERE profile_type = 'athlete' ORDER BY id"
    ).fetchall()
    for profile in profiles:
        profile_id = str(profile["id"])
        profile_ref = firebase.profile(profile_id)
        details = connection.execute("SELECT height_cm FROM profile_details WHERE user_id = ?", (profile["id"],)).fetchone()
        writer.set(profile_ref, {
            "id": profile_id,
            "username": profile["username"],
            "profile_type": profile["profile_type"],
            "created_at": profile["created_at"],
            "height_cm": details["height_cm"] if details else None,
        }, merge=True)

        exercises = connection.execute(
            "SELECT id, name, tracking_type, sort_order FROM exercises WHERE user_id = ? ORDER BY sort_order, id",
            (profile["id"],),
        ).fetchall()
        for exercise in exercises:
            writer.set(firebase.exercises(profile_id).document(str(exercise["id"])), {
                "id": str(exercise["id"]),
                "name": exercise["name"],
                "tracking_type": exercise["tracking_type"],
                "sort_order": exercise["sort_order"],
            }, merge=True)

        weights = connection.execute(
            "SELECT measurement_date, weight_kg, created_at FROM weight_entries WHERE user_id = ?",
            (profile["id"],),
        ).fetchall()
        for weight in weights:
            writer.set(firebase.profile(profile_id).collection("weights").document(weight["measurement_date"]), {
                "measurement_date": weight["measurement_date"],
                "weight_kg": weight["weight_kg"],
                "created_at": weight["created_at"],
            }, merge=True)

        days = connection.execute(
            "SELECT id, workout_date, completed FROM workout_days WHERE user_id = ?",
            (profile["id"],),
        ).fetchall()
        for day in days:
            day_ref = firebase.workouts(profile_id).document(day["workout_date"])
            session = connection.execute(
                "SELECT active_seconds, break_seconds, updated_at FROM workout_sessions WHERE workout_day_id = ?",
                (day["id"],),
            ).fetchone()
            writer.set(day_ref, {
                "profile_id": profile_id,
                "workout_date": day["workout_date"],
                "completed": bool(day["completed"]),
                "active_seconds": session["active_seconds"] if session else 0,
                "break_seconds": session["break_seconds"] if session else 0,
                "updated_at": session["updated_at"] if session else day["workout_date"],
            }, merge=True)
            sets = connection.execute(
                """
                SELECT id, exercise_id, set_number, repetitions, weight_kg,
                       distance_km, duration_seconds, created_at
                FROM exercise_sets WHERE workout_day_id = ?
                """,
                (day["id"],),
            ).fetchall()
            for workout_set in sets:
                writer.set(day_ref.collection("sets").document(str(workout_set["id"])), {
                    "id": str(workout_set["id"]),
                    "exercise_id": str(workout_set["exercise_id"]),
                    "set_number": workout_set["set_number"],
                    "repetitions": workout_set["repetitions"],
                    "weight_kg": workout_set["weight_kg"],
                    "distance_km": workout_set["distance_km"],
                    "duration_seconds": workout_set["duration_seconds"],
                    "created_at": workout_set["created_at"],
                }, merge=True)


def migrate_notes(connection, firebase, writer):
    boards = connection.execute("SELECT id, name, access_scope, created_by_user_id, created_at FROM note_boards").fetchall()
    for board in boards:
        board_ref = firebase.household.collection("noteBoards").document(str(board["id"]))
        writer.set(board_ref, {
            "id": str(board["id"]),
            "name": board["name"],
            "access_scope": board["access_scope"],
            "created_by_profile_id": str(board["created_by_user_id"]),
            "created_at": board["created_at"],
        }, merge=True)
        notes = connection.execute(
            """
            SELECT id, content, color, due_date, created_at, updated_at
            FROM sticky_notes WHERE board_id = ?
            """,
            (board["id"],),
        ).fetchall()
        for note in notes:
            writer.set(board_ref.collection("notes").document(str(note["id"])), {
                "id": str(note["id"]),
                "board_id": str(board["id"]),
                "content": note["content"],
                "color": note["color"],
                "due_date": note["due_date"],
                "created_at": note["created_at"],
                "updated_at": note["updated_at"],
            }, merge=True)


def migrate_dashboard(connection, firebase, writer, members):
    row = connection.execute(
        "SELECT app_order FROM dashboard_preferences WHERE account_key = 'development'"
    ).fetchone()
    if not row:
        return
    order = json.loads(row["app_order"])
    for uid in members.values():
        writer.set(firebase.household.collection("dashboardPreferences").document(uid), {
            "app_order": order,
        }, merge=True)


def migrate_members(connection, firebase, writer, members):
    for profile_name, uid in members.items():
        profile = connection.execute(
            "SELECT id, username FROM users WHERE lower(username) = ? AND profile_type = 'athlete'",
            (profile_name,),
        ).fetchone()
        if profile is None:
            raise SystemExit(f"Nie znaleziono profilu treningowego: {profile_name}")
        writer.set(firebase.member(uid), {
            "profile_id": str(profile["id"]),
            "profile_username": profile["username"],
            "role": "member",
        }, merge=True)


if __name__ == "__main__":
    main()
