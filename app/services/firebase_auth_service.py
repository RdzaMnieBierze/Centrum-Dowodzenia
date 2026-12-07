from __future__ import annotations

import logging
from datetime import datetime, timezone

from fastapi import Request

from app.firebase import FirebaseContext, as_iso


logger = logging.getLogger(__name__)


class FirebaseAuthService:
    def __init__(self, firebase: FirebaseContext):
        self.firebase = firebase

    def get_session(self, request: Request):
        authorization = request.headers.get("authorization", "")
        scheme, _, token = authorization.partition(" ")
        if scheme.lower() != "bearer" or not token:
            return None

        try:
            from firebase_admin import auth

            decoded = auth.verify_id_token(token)
        except Exception:  # Firebase exposes several provider-specific token errors.
            logger.warning("Rejected invalid Firebase ID token")
            return None

        if not self.is_google_token(decoded):
            logger.warning("Rejected Firebase token from a non-Google provider")
            return None

        uid = str(decoded.get("uid", ""))
        member_snapshot = self.firebase.member(uid).get()
        if not member_snapshot.exists:
            logger.warning("Firebase user is not a household member: %s", uid)
            return None

        member = member_snapshot.to_dict() or {}
        profile_id = str(member.get("profile_id", ""))
        profile_snapshot = self.firebase.profile(profile_id).get()
        if not profile_snapshot.exists:
            logger.warning("Missing Firestore profile for Firebase user: %s", uid)
            return None

        profile = profile_snapshot.to_dict() or {}
        return {
            "uid": uid,
            "profile_id": profile_id,
            "profile": {
                "id": profile_id,
                "username": profile.get("username", member.get("profile_username", "")),
                "created_at": as_iso(profile.get("created_at")),
            },
            "expires_at": self._expiry(decoded.get("exp")),
            "auth_mode": "firebase",
        }

    @staticmethod
    def is_google_token(decoded) -> bool:
        firebase_claims = decoded.get("firebase")
        return isinstance(firebase_claims, dict) and firebase_claims.get("sign_in_provider") == "google.com"

    @staticmethod
    def _expiry(value):
        if not value:
            return None
        return datetime.fromtimestamp(int(value), tz=timezone.utc).isoformat(timespec="seconds")
