from collections.abc import Callable
from datetime import datetime, timezone
from random import sample, shuffle
from unicodedata import normalize
from uuid import NAMESPACE_URL, uuid5

from app.models.darts import (
    DART_FIELDS, Dart, DartsGame, DartsMatch, DartsMatchWrite, DartsPlayer, LegDraw,
    match_winners, replay_game, validate_match_edit,
)
from app.models.darts_training import DartsTrainingSession, DartsTrainingSessionWrite
from app.services.darts_storage import FirestoreDartsStorage, SQLiteDartsStorage


class DartsMatchNotFound(Exception):
    pass


class DartsMatchChanged(Exception):
    pass


class DartsTrainingSessionNotFound(Exception):
    pass


class DartsTrainingSessionChanged(Exception):
    pass


def list_darts_profiles(users, firebase=None):
    profiles = users.list_workout_profiles()
    if firebase is not None:
        member_profiles = {
            str(member.to_dict().get("profile_id"))
            for member in firebase.household.collection("members").select(["profile_id"]).stream()
        }
        profiles = [profile for profile in profiles if str(profile["id"]) in member_profiles]
    return [DartsPlayer(id=f'profile:{profile["id"]}', name=profile["username"]) for profile in profiles]


def draw_leg(mode: str, player_count: int) -> LegDraw:
    if mode == "colors":
        colors = ["black", "white"] * ((player_count + 1) // 2)
        shuffle(colors)
        return LegDraw(colors=colors[:player_count])

    cards = []
    for _ in range(player_count):
        card = [
            Dart(field=field, multiplier=multiplier)
            for multiplier, count in ((1, 18), (2, 5), (3, 2))
            for field in sample(DART_FIELDS if multiplier != 3 else range(1, 21), count)
        ]
        shuffle(card)
        cards.append(card)
    return LegDraw(cards=cards)


class DartsService:
    def __init__(
        self,
        store: FirestoreDartsStorage | SQLiteDartsStorage,
        profiles: Callable[[], list[DartsPlayer]],
    ):
        self.store = store
        self.profiles = profiles

    def list_players(self):
        guests = sorted(self.store.list_guests(), key=lambda guest: guest.name.casefold())
        return [*self.profiles(), *guests]

    def add_guest(self, name: str):
        name = " ".join(normalize("NFC", name).split())
        if not name:
            raise ValueError("Podaj imię lub pseudonim gościa")
        guest_id = uuid5(NAMESPACE_URL, "centrum-darts-guest:" + name.casefold()).hex
        return self.store.add_guest(DartsPlayer(id=f"guest:{guest_id}", name=name))

    def list_matches(self, profile_id: str):
        return sorted(self.store.list_matches(profile_id), key=lambda match: match.updated_at, reverse=True)

    @staticmethod
    def _accessible(match: DartsMatch | None, profile_id: str) -> DartsMatch:
        if not match or profile_id not in match.viewer_ids:
            raise DartsMatchNotFound()
        return match

    def get_match(self, profile_id: str, match_id: str):
        return self._accessible(self.store.get_match(match_id), profile_id)

    def delete_match(self, profile_id: str, match_id: str, revision: int):
        def remove(current: DartsMatch | None):
            match = self._accessible(current, profile_id)
            if match.revision != revision:
                raise DartsMatchChanged()
            return None

        self.store.update_match(match_id, remove)

    def save_match(self, profile_id: str, match_id: str, body: DartsMatchWrite):
        roster = {player.id: player for player in self.list_players()} if body.revision == 0 else {}
        now = datetime.now(timezone.utc).isoformat(timespec="milliseconds")

        def update(current: DartsMatch | None):
            if current is None:
                if body.revision != 0:
                    raise DartsMatchNotFound()
                if body.rules.mode == "clock" and len(body.playerIds) != 1:
                    raise ValueError("Najszybsze kółko to gra solo. Wybierz jednego gracza.")
                if any(player_id not in roster for player_id in body.playerIds):
                    raise ValueError("Wybierz graczy z listy Darta")
                players = [roster[player_id] for player_id in body.playerIds]
                viewer_ids = sorted({profile_id, *(player.id.removeprefix("profile:") for player in players if player.id.startswith("profile:"))})
            else:
                current = self._accessible(current, profile_id)
                players, viewer_ids = current.game.players, current.viewer_ids
                if body.rules != current.game.rules or body.playerIds != [player.id for player in players]:
                    raise ValueError("Skład i zasady trwającego meczu są stałe")

            game = DartsGame(rules=body.rules, players=players, legs=body.legs)
            if body.rules.mode in ("colors", "bingo"):
                game.draws = list(current.game.draws) if current else []
                if len(game.legs) > len(game.draws):
                    if len(game.legs) != len(game.draws) + 1 or game.legs[-1]:
                        raise ValueError("Rozpocznij pusty leg, aby wylosować pola graczy")
                    game.draws.append(draw_leg(body.rules.mode, len(players)))
                elif current and game.draws:
                    # Removing a legacy visit also moves its scoring boundaries back one visit.
                    draw = game.draws[-1]
                    old, new = current.game.legs[-1], game.legs[-1]
                    if len(new) < len(old):
                        update = {}
                        if draw.singlesOnlyVisits and new[:draw.singlesOnlyVisits] != old[:draw.singlesOnlyVisits]:
                            update["singlesOnlyVisits"] = draw.singlesOnlyVisits - 1
                        if draw.overshootCheckoutVisits and new[:draw.overshootCheckoutVisits] != old[:draw.overshootCheckoutVisits]:
                            update["overshootCheckoutVisits"] = draw.overshootCheckoutVisits - 1
                        if update:
                            game.draws[-1] = draw.model_copy(update=update)
            if current and current.game == game:
                return current
            if current and current.revision != body.revision:
                raise DartsMatchChanged()

            legs = replay_game(game)
            old_legs = replay_game(current.game) if current else []
            if current:
                validate_match_edit(current.game, game, old_legs, legs)
            completed = sum(leg.next_player is None for leg in legs)
            winners = match_winners(legs, game.rules.legCount)
            leg_dates = []
            for index, leg in enumerate(legs):
                if leg.next_player is not None or not current:
                    leg_dates.append(None)
                elif index < len(old_legs) and old_legs[index].next_player is None:
                    leg_dates.append(current.leg_finished_at[index])
                else:
                    leg_dates.append(now)
            return DartsMatch(
                id=match_id,
                revision=current.revision + 1 if current else 1,
                viewer_ids=viewer_ids,
                game=game,
                created_at=current.created_at if current else now,
                updated_at=now,
                leg_finished_at=leg_dates,
                completed_legs=completed,
                finished_at=((current.finished_at if current else None) or now) if winners else None,
                winner_ids=winners,
            )

        return self.store.update_match(match_id, update)

    def list_training_sessions(self, profile_id: str):
        return sorted(
            self.store.list_training_sessions(profile_id),
            key=lambda session: session.updated_at,
            reverse=True,
        )

    def save_training_session(self, profile_id: str, session_id: str, body: DartsTrainingSessionWrite):
        now = datetime.now(timezone.utc).isoformat(timespec="milliseconds")

        def update(current: DartsTrainingSession | None):
            if current is None:
                if body.revision != 0:
                    raise DartsTrainingSessionNotFound()
                return DartsTrainingSession(
                    id=session_id,
                    revision=1,
                    profile_id=profile_id,
                    drill_id=body.drill_id,
                    throws=body.throws,
                    created_at=now,
                    updated_at=now,
                    completed_at=now if body.completed else None,
                )

            if current.profile_id != profile_id:
                raise DartsTrainingSessionNotFound()
            if current.revision != body.revision:
                raise DartsTrainingSessionChanged()
            if current.drill_id != body.drill_id:
                raise ValueError("Rodzaj ćwiczenia w zapisanej sesji jest stały")
            if current.completed_at is not None:
                if body.throws != current.throws or not body.completed:
                    raise ValueError("Zakończona sesja treningowa jest tylko do odczytu")
                return current
            if body.completed and not body.throws:
                raise ValueError("Zapisz przynajmniej jeden rzut przed zakończeniem treningu")
            if body.throws == current.throws and not body.completed:
                return current

            return current.model_copy(update={
                "revision": current.revision + 1,
                "throws": body.throws,
                "updated_at": now,
                "completed_at": now if body.completed else None,
            })

        return self.store.update_training_session(session_id, update)

