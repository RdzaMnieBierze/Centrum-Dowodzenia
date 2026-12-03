import os
from dataclasses import dataclass


def _env_bool(name: str, default: bool) -> bool:
    value = os.getenv(name)
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


@dataclass(frozen=True)
class Settings:
    auth_enabled: bool
    session_cookie_name: str
    session_ttl_seconds: int
    session_cookie_secure: bool
    session_cookie_samesite: str
    session_hash_pepper: str

    @classmethod
    def from_environment(cls):
        ttl = int(os.getenv("AUTH_SESSION_TTL_SECONDS", str(60 * 60 * 24 * 14)))
        if ttl < 300:
            raise ValueError("AUTH_SESSION_TTL_SECONDS musi wynosić co najmniej 300 sekund")
        samesite = os.getenv("AUTH_SESSION_COOKIE_SAMESITE", "lax").strip().lower()
        if samesite not in {"lax", "strict", "none"}:
            raise ValueError("AUTH_SESSION_COOKIE_SAMESITE musi być równe lax, strict albo none")
        return cls(
            auth_enabled=_env_bool("AUTH_ENABLED", False),
            session_cookie_name=os.getenv("AUTH_SESSION_COOKIE_NAME", "centrum_session"),
            session_ttl_seconds=ttl,
            session_cookie_secure=_env_bool("AUTH_SESSION_COOKIE_SECURE", False),
            session_cookie_samesite=samesite,
            session_hash_pepper=os.getenv("AUTH_SESSION_HASH_PEPPER", ""),
        )


settings = Settings.from_environment()
