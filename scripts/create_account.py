"""Create an authentication account from the server/admin machine.

There is deliberately no public API endpoint for this operation.
"""

import argparse
import sys
from getpass import getpass
from pathlib import Path


PROJECT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_ROOT))

from app.db.database import Database
from app.db.schema import DatabaseInitializer
from app.services.auth_service import AuthService


def main() -> int:
    parser = argparse.ArgumentParser(description="Utwórz konto Centrum Dowodzenia")
    parser.add_argument("--username", required=True, help="Nazwa logowania")
    parser.add_argument("--profile", required=True, help="Profil treningowy, np. Antek albo Julka")
    parser.add_argument(
        "--db",
        type=Path,
        default=PROJECT_ROOT / "workouts.sqlite3",
        help="Ścieżka do bazy SQLite",
    )
    args = parser.parse_args()

    password = getpass("Hasło (minimum 10 znaków): ")
    confirmation = getpass("Powtórz hasło: ")
    if password != confirmation:
        parser.error("Hasła nie są identyczne")

    database = Database(args.db)
    DatabaseInitializer(database).run()
    with database.connection() as db:
        profile = db.execute(
            "SELECT id FROM users WHERE username = ? AND profile_type = 'athlete'",
            (args.profile,),
        ).fetchone()
    if profile is None:
        parser.error(f"Nie znaleziono profilu treningowego: {args.profile}")

    try:
        account = AuthService(database).create_account(args.username, password, profile["id"])
    except ValueError as error:
        parser.error(str(error))
    print(f"Utworzono konto {account['username']} dla profilu {account['profile']['username']}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
