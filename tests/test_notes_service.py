from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from app.db.database import Database
from app.db.schema import DatabaseInitializer
from app.models.schemas import NoteBoardRequest, StickyNoteRequest
from app.services.notes_service import NotesService


class NotesAccessTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = TemporaryDirectory()
        self.database = Database(Path(self.temp_dir.name) / 'notes.sqlite3')
        DatabaseInitializer(self.database).run()
        self.service = NotesService(self.database)
        with self.database.connection() as db:
            rows = db.execute(
                "SELECT id, username FROM users WHERE username IN ('Antek', 'Julka')"
            ).fetchall()
        self.profile_ids = {row['username']: row['id'] for row in rows}

    def tearDown(self):
        self.temp_dir.cleanup()

    def test_overview_and_mutations_are_limited_to_visible_boards(self):
        antek_id = self.profile_ids['Antek']
        julka_id = self.profile_ids['Julka']
        antek_board = self.service.create_board(
            antek_id,
            NoteBoardRequest(name='Antek', access_scope='antek'),
        )
        julka_board = self.service.create_board(
            julka_id,
            NoteBoardRequest(name='Julka', access_scope='julka'),
        )
        shared_board = self.service.create_board(
            antek_id,
            NoteBoardRequest(name='Wspólna', access_scope='shared'),
        )

        self.service.create_note(
            antek_id,
            antek_board['id'],
            StickyNoteRequest(content='Prywatna', color='sun'),
        )
        self.service.create_note(
            julka_id,
            julka_board['id'],
            StickyNoteRequest(content='Prywatna Julki', color='sky'),
        )
        self.service.create_note(
            antek_id,
            shared_board['id'],
            StickyNoteRequest(content='Dla obojga', color='mint'),
        )

        antek_overview = self.service.get_overview(antek_id)
        julka_overview = self.service.get_overview(julka_id)
        self.assertEqual(
            {board['name'] for board in antek_overview['boards']},
            {'Antek', 'Wspólna'},
        )
        self.assertEqual(
            {board['name'] for board in julka_overview['boards']},
            {'Julka', 'Wspólna'},
        )
        self.assertEqual(
            {note['content'] for board in julka_overview['boards'] for note in board['notes']},
            {'Prywatna Julki', 'Dla obojga'},
        )

        with self.assertRaises(ValueError):
            self.service.create_board(
                antek_id,
                NoteBoardRequest(name='Forbidden', access_scope='julka'),
            )
        with self.assertRaises(ValueError):
            self.service.create_board(
                julka_id,
                NoteBoardRequest(name='Forbidden', access_scope='antek'),
            )
        with self.assertRaises(ValueError):
            self.service.update_board(
                antek_id,
                shared_board['id'],
                NoteBoardRequest(name='Forbidden', access_scope='julka'),
            )

        with self.assertRaises(ValueError):
            self.service.create_note(
                julka_id,
                antek_board['id'],
                StickyNoteRequest(content='Nie powinno się udać', color='rose'),
            )
        with self.assertRaises(ValueError):
            self.service.update_board(
                julka_id,
                antek_board['id'],
                NoteBoardRequest(name='Przejęta', access_scope='shared'),
            )
        with self.assertRaises(ValueError):
            self.service.delete_board(julka_id, antek_board['id'])


if __name__ == '__main__':
    unittest.main()
