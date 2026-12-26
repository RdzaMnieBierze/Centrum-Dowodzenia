from collections import Counter
from dataclasses import dataclass
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


DART_FIELDS = (*range(1, 21), 25)
PlayerId = Annotated[str, Field(min_length=1, max_length=160)]


class DartsInput(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class Dart(DartsInput):
    field: int = Field(ge=0, le=25)
    multiplier: Literal[1, 2, 3]

    @model_validator(mode="after")
    def check_field(self):
        if self.field == 0 and self.multiplier == 1:
            return self
        if self.field not in DART_FIELDS or (self.field == 25 and self.multiplier == 3):
            raise ValueError("Nieprawidłowe pole lub mnożnik lotki")
        return self


class DartsRules(DartsInput):
    startScore: Literal[301, 501, 701]
    legCount: Literal[1, 3, 5]
    doubleIn: bool
    doubleOut: bool
    legEnd: Literal["first", "all"]


class DartsTurn(DartsInput):
    playerId: PlayerId
    darts: list[Dart] = Field(min_length=1, max_length=3)


LegTurns = Annotated[list[DartsTurn], Field(max_length=2000)]
MatchLegs = Annotated[list[LegTurns], Field(min_length=1, max_length=5)]


class DartsMatchWrite(DartsInput):
    revision: int = Field(ge=0)
    rules: DartsRules
    playerIds: list[PlayerId] = Field(min_length=1, max_length=32)
    legs: MatchLegs


class DartsGuestRequest(DartsInput):
    name: str = Field(min_length=1, max_length=40)


class DartsPlayer(BaseModel):
    id: PlayerId
    name: str


class DartsGame(BaseModel):
    rules: DartsRules
    players: list[DartsPlayer]
    legs: MatchLegs


class DartsMatch(BaseModel):
    id: str
    revision: int
    viewer_ids: list[str]
    game: DartsGame
    created_at: str
    updated_at: str
    leg_finished_at: list[str | None]
    completed_legs: int
    finished_at: str | None
    winner_ids: list[str]


@dataclass(frozen=True)
class Visit:
    points: int
    remaining: int
    opened: bool
    darts_used: int
    outcome: Literal["scored", "bust", "checkout"]


@dataclass
class Leg:
    visits: list[Visit]
    finish_order: list[str]
    next_player: str | None


def score_visit(rules: DartsRules, remaining: int, opened: bool, darts: list[Dart]) -> Visit:
    before, was_opened = remaining, opened
    for number, dart in enumerate(darts, 1):
        if not opened and dart.multiplier != 2:
            continue
        opened = True
        remaining -= dart.field * dart.multiplier
        if remaining < 0 or (rules.doubleOut and (remaining == 1 or (remaining == 0 and dart.multiplier != 2))):
            return Visit(0, before, was_opened, number, "bust")
        if remaining == 0:
            return Visit(before, 0, opened, number, "checkout")
    return Visit(before - remaining, remaining, opened, len(darts), "scored")


def replay_game(game: DartsGame) -> list[Leg]:
    rules = game.rules
    player_ids = [player.id for player in game.players]
    if not player_ids or len(set(player_ids)) != len(player_ids) or len(game.legs) > rules.legCount:
        raise ValueError("Nieprawidłowy skład meczu lub liczba legów")

    legs = []
    finish_count = 1 if rules.legEnd == "first" else len(player_ids)
    for index, turns in enumerate(game.legs):
        if legs and legs[-1].next_player is not None:
            raise ValueError("Poprzedni leg wymaga zamknięcia")
        scores = dict.fromkeys(player_ids, (rules.startScore, not rules.doubleIn))
        visits, finish_order = [], []
        last_index = (index - 1) % len(player_ids)
        for turn in turns:
            if turn.playerId not in scores or scores[turn.playerId][0] == 0 or len(finish_order) == finish_count:
                raise ValueError("Kolejka należy do gracza spoza gry albo leg jest już zakończony")
            remaining, opened = scores[turn.playerId]
            visit = score_visit(rules, remaining, opened, turn.darts)
            if visit.darts_used != len(turn.darts):
                raise ValueError("Kolejka zawiera lotki po zamknięciu lub buście")
            scores[turn.playerId] = (visit.remaining, visit.opened)
            visits.append(visit)
            if visit.outcome == "checkout":
                finish_order.append(turn.playerId)
            last_index = player_ids.index(turn.playerId)

        next_player = None
        if len(finish_order) < finish_count:
            order = player_ids[last_index + 1:] + player_ids[:last_index + 1]
            next_player = next(player_id for player_id in order if scores[player_id][0] > 0)
        legs.append(Leg(visits, finish_order, next_player))
    return legs


def match_winners(legs: list[Leg], leg_count: int) -> list[str]:
    if not legs or legs[-1].next_player is not None:
        return []
    wins = Counter(leg.finish_order[0] for leg in legs if leg.finish_order)
    most_wins = max(wins.values(), default=0)
    if most_wins <= leg_count // 2 and len(legs) < leg_count:
        return []
    return [player_id for player_id, count in wins.items() if count == most_wins]


def validate_match_edit(before: DartsGame, after: DartsGame, before_legs: list[Leg], after_legs: list[Leg]):
    old, new = before.legs, after.legs
    if new[:-1] == old and new[-1] == []:
        if match_winners(before_legs, before.rules.legCount):
            raise ValueError("Mecz został już rozstrzygnięty")
        return
    if new[:-1] == old[:-1]:
        previous, current = old[-1], new[-1]
        if len(current) == len(previous) + 1 and current[:-1] == previous:
            turn = current[-1]
            visit = after_legs[-1].visits[-1]
            if turn.playerId != before_legs[-1].next_player:
                raise ValueError("To kolejka innego gracza")
            if len(turn.darts) < 3 and visit.outcome == "scored":
                raise ValueError("Zapisz trzy lotki lub zakończ kolejkę zejściem albo bustem")
            return
        if len(current) == len(previous) - 1:
            index = next((i for i, pair in enumerate(zip(previous, current)) if pair[0] != pair[1]), len(current))
            if previous[:index] + previous[index + 1:] == current:
                return
    raise ValueError("Zapisz jedną kolejkę, usuń wpis z bieżącego lega lub rozpocznij kolejny leg")
