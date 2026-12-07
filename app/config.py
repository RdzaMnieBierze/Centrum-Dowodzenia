import os
from dataclasses import dataclass


def _env_bool(name: str, default: bool) -> bool:
    value = os.getenv(name)
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


@dataclass(frozen=True)
class Settings:
    storage_backend: str
    auth_provider: str
    auth_enabled: bool
    session_cookie_name: str
    session_ttl_seconds: int
    session_cookie_secure: bool
    session_cookie_samesite: str
    session_hash_pepper: str
    firebase_project_id: str
    firebase_household_id: str
    firebase_service_account_json: str
    firebase_service_account_file: str
    cors_origins: tuple[str, ...]

    @classmethod
    def from_environment(cls):
        storage_backend = os.getenv("STORAGE_BACKEND", "sqlite").strip().lower()
        if storage_backend not in {"sqlite", "firestore"}:
            raise ValueError("STORAGE_BACKEND must be sqlite or firestore")
        auth_provider = os.getenv(
            "AUTH_PROVIDER",
            "firebase" if storage_backend == "firestore" else "session",
        ).strip().lower()
        if auth_provider not in {"session", "firebase"}:
            raise ValueError("AUTH_PROVIDER must be session or firebase")
        ttl = int(os.getenv("AUTH_SESSION_TTL_SECONDS", str(60 * 60 * 24 * 14)))
        if ttl < 300:
            raise ValueError("AUTH_SESSION_TTL_SECONDS musi wynosić co najmniej 300 sekund")
        samesite = os.getenv("AUTH_SESSION_COOKIE_SAMESITE", "lax").strip().lower()
        if samesite not in {"lax", "strict", "none"}:
            raise ValueError("AUTH_SESSION_COOKIE_SAMESITE musi być równe lax, strict albo none")
        origins = tuple(
            origin.strip().rstrip("/")
            for origin in os.getenv("CORS_ORIGINS", "").split(",")
            if origin.strip()
        )
        return cls(
            storage_backend=storage_backend,
            auth_provider=auth_provider,
            auth_enabled=_env_bool("AUTH_ENABLED", False),
            session_cookie_name=os.getenv("AUTH_SESSION_COOKIE_NAME", "centrum_session"),
            session_ttl_seconds=ttl,
            session_cookie_secure=_env_bool("AUTH_SESSION_COOKIE_SECURE", False),
            session_cookie_samesite=samesite,
            session_hash_pepper=os.getenv("AUTH_SESSION_HASH_PEPPER", ""),
            firebase_project_id=os.getenv("FIREBASE_PROJECT_ID", "").strip(),
            firebase_household_id=os.getenv("FIREBASE_HOUSEHOLD_ID", "").strip(),
            firebase_service_account_json=os.getenv("FIREBASE_SERVICE_ACCOUNT_JSON", ""),
            firebase_service_account_file=os.getenv("GOOGLE_APPLICATION_CREDENTIALS", "").strip(),
            cors_origins=origins,
        )


settings = Settings.from_environment()
