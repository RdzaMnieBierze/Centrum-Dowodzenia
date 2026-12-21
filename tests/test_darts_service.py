import json
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import Mock, patch

from pydantic import ValidationError

from app.db.database import Database
from app.db.schema import DatabaseInitializer
from app.models.darts import DartsMatchWrite, DartsPlayer, replay_game
from app.services.darts_service import DartsMatchChanged, DartsMatchNotFound, DartsService, list_darts_profiles
from app.services.darts_storage import FirestoreDartsStorage, SQLiteDartsStorage


ANTEK = DartsPlayer(id="profile:1", name="Antek")
JULKA = DartsPlayer(id="profile:2", name="Julka")
OTHER = DartsPlayer(id="profile:3", name="Inny profil")
MATCH_ID = "a" * 32
RULES = {"startScore": 301, "legCount": 1, "doubleIn": False, "doubleOut": True, "legEnd": "first"}


def dart(field, multiplier=1):
    return {"field": field, "multiplier": multiplier}


def turn(player, *darts):
    return {"playerId": player.id, "darts": list(darts)}


def write(revision=0, legs=None, players=None, **rules):
    return DartsMatchWrite.model_validate({
        "revision": revision,
        "rules": {**RULES, **rules},
        "playerIds": [player.id for player in players or (ANTEK, JULKA)],
        "legs": [[]] if legs is None else legs,
    })


class DartsServiceTests(unittest.TestCase):
    def setUp(self):
        self.tmp = TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        database = Database(Path(self.tmp.name) / "darts.sqlite3")
        DatabaseInitializer(database).run()
        self.store = SQLiteDartsStorage(database)
        self.service = DartsService(self.store, lambda: [ANTEK, JULKA, OTHER])

    def test_guest_identity_and_shared_game_resume_on_a_second_profile(self):
        guest = self.service.add_guest("  Ada   Test ")
        self.assertEqual(self.service.add_guest("ada test"), guest)
        self.assertEqual(self.service.list_players(), [ANTEK, JULKA, OTHER, guest])

        players = [ANTEK, JULKA, guest]
        self.service.save_match("1", MATCH_ID, write(players=players))
        turns = [turn(ANTEK, dart(0), dart(20, 3), dart(1))]
        saved = self.service.save_match("1", MATCH_ID, write(1, [turns], players))
        self.assertEqual(saved.revision, 2)

        other_device = DartsService(self.store, self.service.profiles)
        self.assertEqual(other_device.get_match("2", MATCH_ID), saved)
        self.assertEqual(other_device.list_matches("2"), [saved])
        self.assertEqual(other_device.list_matches("3"), [])
        self.assertEqual(replay_game(saved.game)[-1].next_player, JULKA.id)
        self.assertEqual(saved.game.legs[0][0].darts[0].field, 0)

    def test_retry_and_concurrent_writes_do_not_duplicate_a_visit(self):
        initial = self.service.save_match("1", MATCH_ID, write())
        self.assertEqual(self.service.save_match("1", MATCH_ID, write()), initial)
        changes = [write(1, [[turn(ANTEK, dart(20), dart(0), dart(value))]]) for value in (1, 2)]

        def append(change):
            try:
                return self.service.save_match("1", MATCH_ID, change)
            except DartsMatchChanged:
                return None

        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(append, changes))
        saved = self.service.get_match("1", MATCH_ID)
        self.assertEqual(results.count(None), 1)
        self.assertEqual(len(saved.game.legs[0]), 1)
        self.assertEqual(saved.revision, 2)
        self.assertEqual(append(changes[results.index(saved)]), saved)
        self.assertEqual(len(self.service.get_match("1", MATCH_ID).game.legs[0]), 1)

    def test_correction_updates_rank_and_keeps_other_players_visits(self):
        triple = dart(20, 3)
        visits = [turn(ANTEK, triple, triple, triple), turn(JULKA, dart(0), dart(1), dart(2)),
                  turn(ANTEK, triple, dart(17, 3), dart(5, 2))]
        finished = self.service.save_match("1", MATCH_ID, write(legs=[visits]))
        self.assertEqual(finished.winner_ids, [ANTEK.id])
        self.assertIsNotNone(finished.finished_at)
        corrected = self.service.save_match("2", MATCH_ID, write(1, [visits[1:]]))
        self.assertIsNone(corrected.finished_at)
        self.assertEqual(corrected.game.legs[0][0].playerId, JULKA.id)
        self.assertEqual(replay_game(corrected.game)[-1].next_player, JULKA.id)

    def test_unrelated_profiles_unknown_players_and_illegal_turns_are_rejected(self):
        self.service.save_match("1", MATCH_ID, write())
        with self.assertRaises(DartsMatchNotFound):
            self.service.get_match("3", MATCH_ID)
        with self.assertRaises(DartsMatchNotFound):
            self.service.save_match("3", MATCH_ID, write(1))
        with self.assertRaisesRegex(ValueError, "listy Darta"):
            self.service.save_match("1", "b" * 32, write(players=[DartsPlayer(id="profile:outside", name="X")]))
        with self.assertRaisesRegex(ValueError, "innego gracza"):
            self.service.save_match("1", MATCH_ID, write(1, [[turn(JULKA, dart(1), dart(2), dart(3))]]))
        with self.assertRaisesRegex(ValueError, "trzy lotki"):
            self.service.save_match("1", MATCH_ID, write(1, [[turn(ANTEK, dart(1))]]))
        with self.assertRaisesRegex(ValueError, "zasady"):
            self.service.save_match("1", MATCH_ID, write(1, doubleOut=False))
        with self.assertRaises(ValidationError):
            write(1, [[turn(ANTEK, dart(25, 3))]])

    def test_firestore_reads_and_writes_the_same_document_in_a_transaction(self):
        firebase = Mock()
        store = FirestoreDartsStorage(firebase)
        reference = store.matches.document.return_value
        reference.get.return_value.exists = False
        service = DartsService(store, lambda: [ANTEK, JULKA])
        store.guests.stream.return_value = []
        with patch("firebase_admin.firestore.transactional", side_effect=lambda callback: callback):
            saved = service.save_match("1", MATCH_ID, write())
        transaction = firebase.firestore.transaction.return_value
        reference.get.assert_called_once_with(transaction=transaction)
        written_ref, document = transaction.set.call_args.args
        self.assertIs(written_ref, reference)
        self.assertEqual(document["viewer_ids"], ["1", "2"])
        self.assertEqual(json.loads(document["payload"])["game"]["legs"], [[]])
        self.assertEqual(saved.revision, 1)

    def test_firestore_roster_contains_only_profiles_of_household_members(self):
        users = Mock()
        users.list_workout_profiles.return_value = [
            {"id": 1, "username": "Antek", "email": "private@example.test"},
            {"id": 2, "username": "Julka"},
            {"id": 3, "username": "Inny profil"},
        ]
        firebase = Mock()
        documents = []
        for profile in ("1", "2"):
            snapshot = Mock()
            snapshot.to_dict.return_value = {"profile_id": profile, "private": "ignored"}
            documents.append(snapshot)
        firebase.household.collection.return_value.select.return_value.stream.return_value = documents
        self.assertEqual(list_darts_profiles(users, firebase), [ANTEK, JULKA])


if __name__ == "__main__":
    unittest.main()
