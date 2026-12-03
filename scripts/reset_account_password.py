"""Reset an account password from the server/admin machine.

This is intentionally an administrator-only operation. There is no public
password-reset endpoint because the project does not have an email provider.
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
    parser = argparse.ArgumentParser(description="Zresetuj hasło konta Centrum Dowodzenia")
    parser.add_argument("--username", required=True, help="Nazwa konta logowania")
    parser.add_argument(
        "--db",
        type=Path,
        default=PROJECT_ROOT / "workouts.sqlite3",
        help="Ścieżka do bazy SQLite",
    )
    args = parser.parse_args()

    password = getpass("Nowe hasło (minimum 10 znaków): ")
    confirmation = getpass("Powtórz nowe hasło: ")
    if password != confirmation:
        parser.error("Hasła nie są identyczne")

    database = Database(args.db)
    DatabaseInitializer(database).run()
    try:
        AuthService(database).reset_password(args.username, password)
    except ValueError as error:
        parser.error(str(error))
    print(f"Hasło konta {args.username} zostało zresetowane. Wszystkie stare sesje unieważniono.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
