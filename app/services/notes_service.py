from datetime import date

from app.db.database import Database
from app.models.schemas import NoteBoardRequest, StickyNoteRequest


NOTE_COLORS = {
    'sun', 'peach', 'coral', 'rose', 'lavender',
    'violet', 'sky', 'mint', 'lime', 'cream',
}


class NotesService:
    def __init__(self, database: Database):
        self.database = database

    def get_overview(self, profile_id: int):
        with self.database.connection() as db:
            scope = self._profile_scope(db, profile_id)
            boards = db.execute(
                """
                SELECT id, name, access_scope, created_at
                FROM note_boards
                WHERE access_scope = 'shared' OR access_scope = ?
                ORDER BY created_at DESC, id DESC
                """,
                (scope,),
            ).fetchall()
            notes = db.execute(
                """
                SELECT sn.id, sn.board_id, sn.content, sn.color, sn.due_date,
                       sn.created_at, sn.updated_at
                FROM sticky_notes sn
                JOIN note_boards nb ON nb.id = sn.board_id
                WHERE nb.access_scope = 'shared' OR nb.access_scope = ?
                ORDER BY sn.due_date IS NULL, sn.due_date, sn.updated_at DESC, sn.id DESC
                """,
                (scope,),
            ).fetchall()

        board_map = {
            row['id']: {
                'id': row['id'],
                'name': row['name'],
                'access_scope': row['access_scope'],
                'created_at': row['created_at'],
                'notes': [],
            }
            for row in boards
        }
        for row in notes:
            if row['board_id'] in board_map:
                board_map[row['board_id']]['notes'].append(self._note_response(row))
        return {'boards': list(board_map.values()), 'colors': sorted(NOTE_COLORS)}

    def create_board(self, profile_id: int, body: NoteBoardRequest):
        name = self._clean_required(body.name, 'Nazwa tablicy nie może być pusta')
        with self.database.connection() as db:
            profile_scope = self._profile_scope(db, profile_id)
            self._validate_board_scope(profile_scope, body.access_scope)
            db.execute(
                "INSERT INTO note_boards (name, access_scope, created_by_user_id) VALUES (?, ?, ?)",
                (name, body.access_scope, profile_id),
            )
            board = db.execute(
                "SELECT id, name, access_scope, created_at FROM note_boards WHERE id = last_insert_rowid()"
            ).fetchone()
        return self._board_response(board)

    def update_board(self, profile_id: int, board_id: int, body: NoteBoardRequest):
        name = self._clean_required(body.name, 'Nazwa tablicy nie może być pusta')
        with self.database.connection() as db:
            profile_scope = self._profile_scope(db, profile_id)
            self._validate_board_scope(profile_scope, body.access_scope)
            self._visible_board(db, profile_id, board_id)
            db.execute(
                "UPDATE note_boards SET name = ?, access_scope = ? WHERE id = ?",
                (name, body.access_scope, board_id),
            )
            board = db.execute(
                "SELECT id, name, access_scope, created_at FROM note_boards WHERE id = ?",
                (board_id,),
            ).fetchone()
        return self._board_response(board)

    def delete_board(self, profile_id: int, board_id: int):
        with self.database.connection() as db:
            self._visible_board(db, profile_id, board_id)
            deleted = db.execute("DELETE FROM note_boards WHERE id = ?", (board_id,)).rowcount
        return bool(deleted)

    def create_note(self, profile_id: int, board_id: int, body: StickyNoteRequest):
        content = self._clean_required(body.content, 'Treść karteczki nie może być pusta')
        due_date = self._parse_due_date(body.due_date)
        with self.database.connection() as db:
            self._visible_board(db, profile_id, board_id)
            db.execute(
                """
                INSERT INTO sticky_notes (board_id, content, color, due_date)
                VALUES (?, ?, ?, ?)
                """,
                (board_id, content, body.color, due_date),
            )
            note = db.execute(
                """
                SELECT id, board_id, content, color, due_date, created_at, updated_at
                FROM sticky_notes WHERE id = last_insert_rowid()
                """
            ).fetchone()
        return self._note_response(note)

    def update_note(self, profile_id: int, note_id: int, body: StickyNoteRequest):
        content = self._clean_required(body.content, 'Treść karteczki nie może być pusta')
        due_date = self._parse_due_date(body.due_date)
        with self.database.connection() as db:
            self._visible_note(db, profile_id, note_id)
            db.execute(
                """
                UPDATE sticky_notes
                SET content = ?, color = ?, due_date = ?, updated_at = CURRENT_TIMESTAMP
                WHERE id = ?
                """,
                (content, body.color, due_date, note_id),
            )
            note = db.execute(
                """
                SELECT id, board_id, content, color, due_date, created_at, updated_at
                FROM sticky_notes WHERE id = ?
                """,
                (note_id,),
            ).fetchone()
        return self._note_response(note)

    def delete_note(self, profile_id: int, note_id: int):
        with self.database.connection() as db:
            self._visible_note(db, profile_id, note_id)
            deleted = db.execute("DELETE FROM sticky_notes WHERE id = ?", (note_id,)).rowcount
        return bool(deleted)

    @staticmethod
    def _profile_scope(db, profile_id: int):
        profile = db.execute(
            "SELECT username FROM users WHERE id = ? AND profile_type = 'athlete'",
            (profile_id,),
        ).fetchone()
        if profile is None:
            raise ValueError('Nie znaleziono aktywnego profilu')
        username = profile['username'].casefold()
        if username == 'antek':
            return 'antek'
        if username == 'julka':
            return 'julka'
        return 'shared'

    @staticmethod
    def _validate_board_scope(profile_scope: str, requested_scope: str):
        if requested_scope not in ('shared', profile_scope):
            raise ValueError('Nie moĹĽesz utworzyÄ‡ prywatnej tablicy drugiego profilu')

    @classmethod
    def _visible_board(cls, db, profile_id: int, board_id: int):
        scope = cls._profile_scope(db, profile_id)
        board = db.execute(
            """
            SELECT id, name, access_scope, created_at
            FROM note_boards
            WHERE id = ? AND (access_scope = 'shared' OR access_scope = ?)
            """,
            (board_id, scope),
        ).fetchone()
        if board is None:
            raise ValueError('Nie znaleziono dostępnej tablicy')
        return board

    @classmethod
    def _visible_note(cls, db, profile_id: int, note_id: int):
        scope = cls._profile_scope(db, profile_id)
        note = db.execute(
            """
            SELECT sn.id, sn.board_id
            FROM sticky_notes sn
            JOIN note_boards nb ON nb.id = sn.board_id
            WHERE sn.id = ? AND (nb.access_scope = 'shared' OR nb.access_scope = ?)
            """,
            (note_id, scope),
        ).fetchone()
        if note is None:
            raise ValueError('Nie znaleziono dostępnej karteczki')
        return note

    @staticmethod
    def _parse_due_date(value: str | None):
        if value in (None, ''):
            return None
        try:
            return date.fromisoformat(value).isoformat()
        except ValueError as error:
            raise ValueError('Termin musi mieć format YYYY-MM-DD') from error

    @staticmethod
    def _clean_required(value: str, message: str):
        cleaned = value.strip()
        if not cleaned:
            raise ValueError(message)
        return cleaned

    @staticmethod
    def _board_response(row):
        return {
            'id': row['id'],
            'name': row['name'],
            'access_scope': row['access_scope'],
            'created_at': row['created_at'],
            'notes': [],
        }

    @staticmethod
    def _note_response(row):
        return {
            'id': row['id'],
            'board_id': row['board_id'],
            'content': row['content'],
            'color': row['color'],
            'due_date': row['due_date'],
            'created_at': row['created_at'],
            'updated_at': row['updated_at'],
        }
