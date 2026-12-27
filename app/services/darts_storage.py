from collections.abc import Callable

from app.db.database import Database
from app.firebase import FirebaseContext
from app.models.darts import DartsMatch, DartsPlayer, match_winners, replay_game


MatchUpdate = Callable[[DartsMatch | None], DartsMatch | None]


def _restore(payload: str) -> DartsMatch:
    match = DartsMatch.model_validate_json(payload)
    # Re-scoring an old leg could move the checkout ahead of later saved throws.
    if match.game.rules.mode == "colors":
        for draw, turns in zip(match.game.draws, match.game.legs):
            if "singlesOnlyVisits" not in draw.model_fields_set:
                draw.singlesOnlyVisits = len(turns)
            if "overshootCheckoutVisits" not in draw.model_fields_set:
                draw.overshootCheckoutVisits = len(turns)
    # Older games could be waiting for another leg after the deciding win.
    if not match.finished_at and match.completed_legs > match.game.rules.legCount // 2:
        legs = replay_game(match.game)
        if not match.game.legs[-1] and match_winners(legs[:-1], match.game.rules.legCount):
            match.game.legs.pop()
            match.leg_finished_at.pop()
            legs.pop()
        match.winner_ids = match_winners(legs, match.game.rules.legCount)
        if match.winner_ids:
            match.finished_at = match.leg_finished_at[-1] or match.updated_at
    return match


def _payload(match: DartsMatch) -> str:
    payload = match.model_dump_json()
    if len(payload.encode("utf-8")) > 900_000:
        raise ValueError("Ten mecz przekroczył limit danych zapisu")
    return payload


class SQLiteDartsStorage:
    def __init__(self, database: Database):
        self.database = database

    def list_guests(self):
        with self.database.connection() as db:
            return [DartsPlayer(**dict(row)) for row in db.execute("SELECT id, name FROM darts_guests")]

    def add_guest(self, guest: DartsPlayer):
        with self.database.connection() as db:
            db.execute("INSERT OR IGNORE INTO darts_guests (id, name) VALUES (?, ?)", (guest.id, guest.name))
            row = db.execute("SELECT id, name FROM darts_guests WHERE id = ?", (guest.id,)).fetchone()
            return DartsPlayer(**dict(row))

    def list_matches(self, profile_id: str):
        with self.database.connection() as db:
            rows = db.execute(
                """
                SELECT payload FROM darts_matches
                WHERE EXISTS (SELECT 1 FROM json_each(payload, '$.viewer_ids') WHERE value = ?)
                """,
                (profile_id,),
            )
            return [_restore(row["payload"]) for row in rows]

    @staticmethod
    def _read(db, match_id: str):
        row = db.execute("SELECT payload FROM darts_matches WHERE id = ?", (match_id,)).fetchone()
        return _restore(row["payload"]) if row else None

    def get_match(self, match_id: str):
        with self.database.connection() as db:
            return self._read(db, match_id)

    def update_match(self, match_id: str, update: MatchUpdate):
        with self.database.connection() as db:
            db.execute("BEGIN IMMEDIATE")
            current = self._read(db, match_id)
            saved = update(current)
            if saved is None:
                db.execute("DELETE FROM darts_matches WHERE id = ?", (match_id,))
            elif saved is not current:
                db.execute(
                    """
                    INSERT INTO darts_matches (id, payload) VALUES (?, ?)
                    ON CONFLICT(id) DO UPDATE SET payload = excluded.payload
                    """,
                    (match_id, _payload(saved)),
                )
            return saved


class FirestoreDartsStorage:
    def __init__(self, firebase: FirebaseContext):
        self.firebase = firebase
        self.guests = firebase.household.collection("dartsGuests")
        self.matches = firebase.household.collection("dartsMatches")

    def list_guests(self):
        return [DartsPlayer.model_validate(snapshot.to_dict()) for snapshot in self.guests.stream()]

    def add_guest(self, guest: DartsPlayer):
        from google.api_core.exceptions import AlreadyExists

        reference = self.guests.document(guest.id)
        try:
            reference.create(guest.model_dump())
            return guest
        except AlreadyExists:
            return DartsPlayer.model_validate(reference.get().to_dict())

    def list_matches(self, profile_id: str):
        from google.cloud.firestore_v1.base_query import FieldFilter

        snapshots = self.matches.where(filter=FieldFilter("viewer_ids", "array_contains", profile_id)).stream()
        return [self._read(snapshot) for snapshot in snapshots]

    @staticmethod
    def _read(snapshot):
        return _restore(snapshot.to_dict()["payload"]) if snapshot.exists else None

    def get_match(self, match_id: str):
        return self._read(self.matches.document(match_id).get())

    def update_match(self, match_id: str, update: MatchUpdate):
        from firebase_admin import firestore

        reference = self.matches.document(match_id)

        @firestore.transactional
        def persist(transaction):
            current = self._read(reference.get(transaction=transaction))
            saved = update(current)
            if saved is None:
                transaction.delete(reference)
            elif saved is not current:
                # The JSON snapshot preserves the nested leg arrays and is replaced atomically.
                transaction.set(reference, {"viewer_ids": saved.viewer_ids, "payload": _payload(saved)})
            return saved

        return persist(self.firebase.firestore.transaction())
