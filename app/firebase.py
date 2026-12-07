"""Small Firebase Admin/Firestore bootstrap used by the cloud storage path."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any

from app.config import settings


class FirebaseContext:
    def __init__(self):
        if not settings.auth_enabled or settings.auth_provider != "firebase":
            raise ValueError("Firestore deployment requires AUTH_ENABLED=1 and AUTH_PROVIDER=firebase")
        if not settings.firebase_household_id:
            raise ValueError("FIREBASE_HOUSEHOLD_ID is required for STORAGE_BACKEND=firestore")

        import firebase_admin
        from firebase_admin import credentials, firestore

        try:
            firebase_admin.get_app()
        except ValueError:
            credential = self._credential(credentials)
            options = {"projectId": settings.firebase_project_id} if settings.firebase_project_id else None
            firebase_admin.initialize_app(credential, options=options)

        self.firestore = firestore.client()
        self.household = self.firestore.collection("households").document(settings.firebase_household_id)
        self.server_timestamp = firestore.SERVER_TIMESTAMP

    @staticmethod
    def _credential(credentials):
        if settings.firebase_service_account_json:
            return credentials.Certificate(json.loads(settings.firebase_service_account_json))
        if settings.firebase_service_account_file:
            return credentials.Certificate(settings.firebase_service_account_file)
        return credentials.ApplicationDefault()

    def profile(self, profile_id: str | int):
        return self.household.collection("profiles").document(str(profile_id))

    def exercises(self, profile_id: str | int):
        return self.profile(profile_id).collection("exercises")

    def workouts(self, profile_id: str | int):
        return self.profile(profile_id).collection("workouts")

    def member(self, uid: str):
        return self.household.collection("members").document(uid)

    def touch(self, profile_id: str | int, resources: list[str], updated_by: str | None = None):
        payload = {
            "resources": resources,
            "updated_at": self.server_timestamp,
            "updated_by": updated_by,
        }
        sync = self.household.collection("sync")
        sync.document(str(profile_id)).set(payload, merge=True)
        sync.document("household").set(payload, merge=True)


def as_iso(value: Any) -> str | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        if value.tzinfo is None:
            value = value.replace(tzinfo=timezone.utc)
        return value.astimezone(timezone.utc).isoformat(timespec="seconds")
    return str(value)
