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
    mode: Literal["x01", "clock", "colors", "bingo"] = "x01"
    startScore: Literal[301, 501, 701]
    legCount: Literal[1, 3, 5]
    doubleIn: bool
    doubleOut: bool
    legEnd: Literal["first", "all"]


class DartsTurn(DartsInput):
    playerId: PlayerId
    darts: list[Dart] = Field(max_length=3)
    timeMs: int | None = Field(default=None, ge=0, le=8_640_000_000_000_000)

    @model_validator(mode="after")
    def check_turn(self):
        if not self.darts and self.timeMs is None:
            raise ValueError("Pusta kolejka wymaga startu stopera")
        return self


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


class LegDraw(BaseModel):
    colors: list[Literal["black", "white"]] = Field(default_factory=list)
    # Visits recorded before doubles and triples counted in Colors.
    singlesOnlyVisits: int = Field(default=0, ge=0)
    # Older visits retain the previous over-target checkout rule.
    overshootCheckoutVisits: int = Field(default=0, ge=0)
    cards: list[list[Dart]] = Field(default_factory=list)


class DartsGame(BaseModel):
    rules: DartsRules
    players: list[DartsPlayer]
    legs: MatchLegs
    draws: list[LegDraw] = Field(default_factory=list)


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
    times: dict[str, int]


BLACK_FIELDS = {20, 18, 13, 10, 2, 3, 7, 8, 14, 12}
BINGO_LINES = (
    *(set(range(row, row + 5)) for row in range(0, 25, 5)),
    *(set(range(col, 25, 5)) for col in range(5)),
    {0, 6, 12, 18, 24}, {4, 8, 12, 16, 20},
)


def score_targets(rules: DartsRules, remaining: int, darts: list[Dart], draw: LegDraw,
                  player_index: int, marks: set[int], *, singles_only: bool = False,
                  allow_overshoot: bool = False) -> Visit:
    points = 0
    for number, dart in enumerate(darts, 1):
        if rules.mode == "colors":
            if 1 <= dart.field <= 20 and (not singles_only or dart.multiplier == 1):
                sector_color = "black" if dart.field in BLACK_FIELDS else "white"
                if sector_color == draw.colors[player_index]:
                    points += dart.field * dart.multiplier
                    if points > remaining and not allow_overshoot:
                        return Visit(0, remaining, True, number, "bust")
        elif rules.mode == "bingo":
            card = draw.cards[player_index]
            if dart in card:
                before = len(marks)
                marks.add(card.index(dart))
                points += len(marks) - before
                if any(line <= marks for line in BINGO_LINES):
                    return Visit(points, 0, True, number, "checkout")
        if points >= remaining:
            return Visit(points, 0, True, number, "checkout")
    return Visit(points, remaining - points, True, len(darts), "scored")


def replay_race(turns: list[DartsTurn], player_ids: list[str], index: int) -> Leg:
    order = player_ids[index % len(player_ids):] + player_ids[:index % len(player_ids)]
    times: dict[str, int] = {}
    visits = []
    started = None
    previous = 0
    target = 1
    for turn in turns:
        if len(times) == len(order) or order[len(times)] != turn.playerId or turn.timeMs is None:
            raise ValueError("Nieprawidłowy gracz lub czas próby")
        if started is None:
            if turn.darts:
                raise ValueError("Najpierw uruchom stoper")
            started = previous = turn.timeMs
            visits.append(Visit(0, 20, True, 0, "scored"))
            continue
        if len(turn.darts) != 1 or turn.timeMs < previous:
            raise ValueError("Zapisz jedną lotkę z poprawnym czasem")
        dart = turn.darts[0]
        if dart.field not in (0, target) or dart.multiplier != 1:
            raise ValueError("Wpisz trafienie bieżącego numeru lub pudło")
        previous = turn.timeMs
        hit = int(dart.field == target)
        target += hit
        done = target == 21
        visits.append(Visit(hit, 21 - target, True, 1, "checkout" if done else "scored"))
        if done:
            times[turn.playerId] = turn.timeMs - started
            started, target = None, 1
    next_player = order[len(times)] if len(times) < len(order) else None
    return Leg(visits, sorted(times, key=times.__getitem__), next_player, times)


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
    if rules.mode in ("colors", "bingo") and len(game.draws) != len(game.legs):
        raise ValueError("Brak losowania dla lega")

    legs = []
    finish_count = 1 if rules.legEnd == "first" else len(player_ids)
    for index, turns in enumerate(game.legs):
        if legs and legs[-1].next_player is not None:
            raise ValueError("Poprzedni leg wymaga zamknięcia")
        if rules.mode == "clock":
            legs.append(replay_race(turns, player_ids, index))
            continue
        draw = game.draws[index] if rules.mode in ("colors", "bingo") else LegDraw()
        if rules.mode == "colors" and len(draw.colors) != len(player_ids):
            raise ValueError("Każdy gracz musi mieć wylosowany kolor")
        if rules.mode == "bingo" and (len(draw.cards) != len(player_ids) or any(len(card) != 25 for card in draw.cards)):
            raise ValueError("Każdy gracz musi mieć planszę 5 × 5")
        start = 25 if rules.mode == "bingo" else rules.startScore
        scores = dict.fromkeys(player_ids, (start, rules.mode != "x01" or not rules.doubleIn))
        marks = {player_id: set() for player_id in player_ids}
        visits, finish_order = [], []
        last_index = (index - 1) % len(player_ids)
        for turn in turns:
            if turn.playerId not in scores or scores[turn.playerId][0] == 0 or len(finish_order) == finish_count:
                raise ValueError("Kolejka należy do gracza spoza gry albo leg jest już zakończony")
            remaining, opened = scores[turn.playerId]
            if turn.timeMs is not None or not turn.darts:
                raise ValueError("Wpisz lotki bez czasu stopera")
            if rules.mode == "x01":
                visit = score_visit(rules, remaining, opened, turn.darts)
            else:
                visit = score_targets(
                    rules, remaining, turn.darts, draw, player_ids.index(turn.playerId), marks[turn.playerId],
                    singles_only=len(visits) < draw.singlesOnlyVisits,
                    allow_overshoot=len(visits) < draw.overshootCheckoutVisits,
                )
                if len(turn.darts) < 3 and visit.outcome == "scored":
                    raise ValueError("Zapisz trzy lotki lub zakończ kolejkę wygraną")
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
        legs.append(Leg(visits, finish_order, next_player, {}))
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
            if before.rules.mode != "clock" and len(turn.darts) < 3 and visit.outcome == "scored":
                raise ValueError("Zapisz trzy lotki lub zakończ kolejkę zejściem albo bustem")
            return
        if len(current) == len(previous) - 1:
            index = next((i for i, pair in enumerate(zip(previous, current)) if pair[0] != pair[1]), len(current))
            if previous[:index] + previous[index + 1:] == current:
                return
    raise ValueError("Zapisz jedną kolejkę, usuń wpis z bieżącego lega lub rozpocznij kolejny leg")
