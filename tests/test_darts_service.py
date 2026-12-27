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

    def test_colors_count_matching_singles_doubles_and_triples(self):
        options = {"mode": "colors", "legCount": 3}
        match = self.service.save_match("1", MATCH_ID, write(**options))
        draw = match.game.draws[0]
        self.assertCountEqual(draw.colors, ["black", "white"])
        hit, wrong = (20, 1) if draw.colors[0] == "black" else (19, 20)
        first = turn(ANTEK, dart(hit), dart(wrong), dart(hit, 2))
        saved = self.service.save_match("2", MATCH_ID, write(1, [[first]], **options))
        self.assertEqual(self.service.get_match("1", MATCH_ID).game.draws, [draw])
        self.assertEqual(self.service.save_match("1", MATCH_ID, write(1, [[first]], **options)), saved)
        self.assertEqual(replay_game(saved.game)[0].visits[0].points, hit * 3)
        second = turn(JULKA, dart(wrong, 3), dart(hit, 3), dart(25, 2))
        updated = self.service.save_match("1", MATCH_ID, write(2, [[first, second]], **options))
        self.assertEqual(replay_game(updated.game)[0].visits[1].points, wrong * 3)

    def test_old_color_leg_keeps_its_original_score_after_reload(self):
        from app.services.darts_storage import _restore

        options = {"mode": "colors", "players": [ANTEK]}
        saved = self.service.save_match("1", MATCH_ID, write(**options))
        hit = 20 if saved.game.draws[0].colors[0] == "black" else 19
        visit = turn(ANTEK, dart(hit), dart(hit, 2), dart(hit, 3))
        saved = self.service.save_match("1", MATCH_ID, write(1, [[visit]], **options))
        payload = saved.model_dump()
        del payload["game"]["draws"][0]["singlesOnlyVisits"]
        old = _restore(json.dumps(payload))
        self.assertEqual(replay_game(old.game)[0].visits[0].points, hit)
        self.assertEqual(replay_game(saved.game)[0].visits[0].points, hit * 6)
        self.store.update_match(MATCH_ID, lambda _: old)
        mixed = self.service.save_match("1", MATCH_ID, write(2, [[visit, visit]], **options))
        self.assertEqual([v.points for v in replay_game(mixed.game)[0].visits], [hit, hit * 6])
        self.assertEqual(mixed.game.draws[0].singlesOnlyVisits, 1)
        latest = turn(ANTEK, dart(hit, 3), dart(0), dart(0))
        self.service.save_match("1", MATCH_ID, write(3, [[visit, visit, latest]], **options))
        corrected = self.service.save_match("1", MATCH_ID, write(4, [[visit, latest]], **options))
        self.assertEqual([v.points for v in replay_game(corrected.game)[0].visits], [hit, hit * 3])

    def test_colors_redraw_for_the_next_leg_keeps_previous_results(self):
        opts = {"mode": "colors", "players": [ANTEK], "legCount": 3}
        saved = self.service.save_match("1", MATCH_ID, write(**opts))
        first_draw = saved.game.draws[0]
        hit = 20 if first_draw.colors[0] == "black" else 19
        turns = [turn(ANTEK, dart(hit), dart(hit), dart(hit)) for _ in range(4)]
        if hit == 20:
            turns.extend([turn(ANTEK, dart(20), dart(20), dart(3)), turn(ANTEK, dart(18))])
        else:
            turns.extend([turn(ANTEK, dart(19), dart(19), dart(19)), turn(ANTEK, dart(16))])
        for revision in range(1, 7):
            saved = self.service.save_match("1", MATCH_ID, write(revision, [turns[:revision]], **opts))
        self.assertEqual(saved.completed_legs, 1)
        saved = self.service.save_match("1", MATCH_ID, write(7, [turns, []], **opts))
        self.assertEqual(len(saved.game.draws), 2)
        self.assertEqual(saved.game.draws[0], first_draw)
        self.assertEqual(self.service.get_match("1", MATCH_ID).game.draws, saved.game.draws)
        self.assertEqual(replay_game(saved.game)[1].next_player, ANTEK.id)

    def test_bingo_cards_are_persistent_weighted_and_win_by_a_line(self):
        saved = self.service.save_match("1", MATCH_ID, write(mode="bingo"))
        cards = saved.game.draws[0].cards
        self.assertEqual(len(cards), 2)
        self.assertNotEqual(cards[0], cards[1])
        for card in cards:
            self.assertEqual(len({(item.field, item.multiplier) for item in card}), 25)
            self.assertEqual([sum(item.multiplier == value for item in card) for value in (1, 2, 3)], [18, 5, 2])
        target = [cards[0][i].model_dump() for i in [0, 6, 12, 18, 24]]
        first = turn(ANTEK, *target[:3])
        other = turn(JULKA, dart(0), dart(0), dart(0))
        visits = [first, other, turn(ANTEK, *target[3:])]
        for revision in range(1, 4):
            saved = self.service.save_match("1", MATCH_ID, write(revision, [visits[:revision]], mode="bingo"))
        self.assertEqual(saved.winner_ids, [ANTEK.id])
        self.assertEqual(saved.game.draws[0].cards, cards)
        reopened = self.service.save_match("2", MATCH_ID, write(4, [visits[:2]], mode="bingo"))
        self.assertEqual(reopened.winner_ids, [])
        self.assertEqual(reopened.game.draws[0].cards, cards)
        with self.assertRaises(ValueError):
            self.service.save_match("1", MATCH_ID, write(5, [[first, other, turn(ANTEK, *target[3:], dart(0))]], mode="bingo"))

    def test_clock_is_solo_and_stops_on_twenty(self):
        def run(player, start, step):
            return [dict(turn(player), timeMs=start), *[
                dict(turn(player, dart(i)), timeMs=start + step * i) for i in range(1, 21)
            ]]

        with self.assertRaisesRegex(ValueError, "solo"):
            self.service.save_match("1", MATCH_ID, write(mode="clock"))
        a = run(ANTEK, 100, 1000)
        options = {"mode": "clock", "players": [ANTEK]}
        for bad in ([a[1]], [a[0], a[2]], [a[0], dict(a[1], timeMs=50)], [a[0], dict(turn(JULKA), timeMs=200)]):
            with self.assertRaises(ValueError):
                self.service.save_match("1", MATCH_ID, write(legs=[bad], **options))
        self.service.save_match("1", MATCH_ID, write(**options))
        self.service.save_match("1", MATCH_ID, write(1, [[a[0]]], **options))
        self.assertEqual(self.service.get_match("1", MATCH_ID).game.legs[0][0].timeMs, 100)
        self.assertEqual(self.service.list_matches("2"), [])
        self.service.save_match("1", MATCH_ID, write(2, [a[:2]], **options))
        partial = self.service.save_match("1", "f" * 32, write(legs=[a[:-1]], **options))
        self.assertFalse(partial.finished_at)
        saved = self.service.save_match("1", "f" * 32, write(1, [a], **options))
        self.assertIsNotNone(saved.finished_at)
        self.assertEqual(replay_game(saved.game)[0].times, {ANTEK.id: 20000})
        self.assertIsNone(replay_game(saved.game)[0].next_player)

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

    def test_best_of_stops_early_blocks_an_extra_leg_and_reopens_on_correction(self):
        triple = dart(20, 3)

        def won_by(player, starter):
            opponent = JULKA if player == ANTEK else ANTEK
            misses = turn(opponent, dart(0), dart(0), dart(0))
            return [
                *([misses] if player != starter else []),
                turn(player, triple, triple, triple), misses, turn(player, triple, dart(17, 3), dart(5, 2)),
            ]

        for index, (limit, winners) in enumerate(((3, "AA"), (5, "AAA"), (5, "AJAA"), (5, "AJAJA"))):
            match_id = str(index) * 32
            legs = [won_by(ANTEK if winner == "A" else JULKA, (ANTEK, JULKA)[i % 2]) for i, winner in enumerate(winners)]
            pending = [*legs[:-1], legs[-1][:-1]]
            first = self.service.save_match("1", match_id, write(legs=pending, legCount=limit))
            self.assertIsNone(first.finished_at)
            result = self.service.save_match("1", match_id, write(1, legs, legCount=limit))
            self.assertEqual(result.winner_ids, [ANTEK.id])
            self.assertEqual(result.finished_at, result.leg_finished_at[-1])
            self.assertIsNotNone(result.finished_at)
            self.assertEqual(result.completed_legs, len(legs))
            if len(legs) < limit:
                with self.assertRaisesRegex(ValueError, "rozstrzygnięty"):
                    self.service.save_match("2", match_id, write(2, [*legs, []], legCount=limit))
            corrected = self.service.save_match("1", match_id, write(2, pending, legCount=limit))
            self.assertIsNone(corrected.finished_at)
            self.assertEqual(corrected.winner_ids, [])

    def test_legacy_match_waiting_for_an_unneeded_leg_closes_without_losing_visits(self):
        triple = dart(20, 3)
        won = [turn(ANTEK, triple, triple, triple), turn(ANTEK, triple, dart(17, 3), dart(5, 2))]
        saved = self.service.save_match("1", MATCH_ID, write(legs=[won, won], legCount=3))
        old = saved.model_copy(deep=True, update={"finished_at": None, "winner_ids": [], "leg_finished_at": [None, None, None]})
        old.game.legs.append([])
        self.store.update_match(MATCH_ID, lambda _: old)
        loaded = self.service.get_match("2", MATCH_ID)
        self.assertEqual(loaded.finished_at, saved.updated_at)
        self.assertEqual(loaded.game.legs, saved.game.legs)
        self.assertEqual(loaded.winner_ids, [ANTEK.id])
        self.assertEqual(self.service.list_matches("1"), [loaded])

    def test_delete_is_limited_to_authorized_profiles_and_the_current_revision(self):
        initial = self.service.save_match("1", MATCH_ID, write())
        with self.assertRaises(DartsMatchNotFound):
            self.service.delete_match("3", MATCH_ID, initial.revision)
        current = self.service.save_match("1", MATCH_ID, write(1, [[turn(ANTEK, dart(1), dart(2), dart(3))]]))
        with self.assertRaises(DartsMatchChanged):
            self.service.delete_match("2", MATCH_ID, initial.revision)
        self.assertEqual(self.service.get_match("1", MATCH_ID), current)
        self.service.delete_match("2", MATCH_ID, current.revision)
        self.assertEqual(self.service.list_matches("1"), [])
        self.assertEqual(self.service.list_matches("2"), [])
        with self.assertRaises(DartsMatchNotFound):
            self.service.get_match("1", MATCH_ID)
        with self.assertRaises(DartsMatchNotFound):
            self.service.save_match("1", MATCH_ID, write(current.revision))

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
        reference.get.return_value.exists = True
        reference.get.return_value.to_dict.return_value = document
        with patch("firebase_admin.firestore.transactional", side_effect=lambda callback: callback):
            with self.assertRaises(DartsMatchChanged):
                service.delete_match("1", MATCH_ID, 2)
            transaction.delete.assert_not_called()
            service.delete_match("2", MATCH_ID, 1)
        transaction.delete.assert_called_once_with(reference)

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
