from collections import Counter

from app.models.darts import DART_FIELDS, DartsMatch, replay_game


COUNT_KEYS = (
    "points", "darts_thrown", "misses", "matches", "matches_finished", "match_wins", "match_draws",
    "legs_finished", "leg_wins", "visits_60", "visits_100", "visits_140", "visits_180",
)


def _percentage(part: int, total: int):
    return 100 * part / total if total else None


def _scoring(points: int, darts: int):
    return {"points": points, "darts_thrown": darts, "average": 3 * points / darts if darts else None}


def _summary(counts: Counter):
    return {
        **{key: counts[key] for key in COUNT_KEYS},
        **_scoring(counts["points"], counts["darts_thrown"]),
    }


def darts_statistics(player_id: str, matches: list[DartsMatch]):
    totals = Counter()
    by_format = {301: Counter(), 501: Counter(), 701: Counter()}
    other_modes = {}
    fields = Counter()
    match_history = []
    best_leg = best_visit = best_checkout = None

    for match in matches:
        game = match.game
        mode = game.rules.mode
        if not any(player.id == player_id for player in game.players):
            continue

        solo = mode == "clock" and len(game.players) == 1
        won = not solo and match.winner_ids == [player_id]
        drew = player_id in match.winner_ids and len(match.winner_ids) > 1
        counts = Counter(
            matches=1, matches_finished=int(not solo and match.finished_at is not None),
            match_wins=int(won), match_draws=int(drew),
        )
        leg_history = []
        for index, (turns, leg) in enumerate(zip(game.legs, replay_game(game)), 1):
            completed = leg.next_player is None
            leg_won = not solo and completed and leg.finish_order[0] == player_id
            leg_points = leg_darts = 0
            for number, (turn, visit) in enumerate(zip(turns, leg.visits), 1):
                if turn.playerId != player_id:
                    continue
                leg_points += visit.points
                leg_darts += visit.darts_used
                for dart in turn.darts:
                    if dart.field:
                        fields[dart.field, dart.multiplier] += 1
                    else:
                        counts["misses"] += 1
                if mode != "x01":
                    continue
                counts["visits_60"] += int(visit.points >= 60)
                counts["visits_100"] += int(visit.points >= 100)
                counts["visits_140"] += int(visit.points >= 140)
                counts["visits_180"] += int(visit.points == 180)

                record = {"match_id": match.id, "leg": index, "visit": number, "points": visit.points}
                if visit.darts_used == 3 and (best_visit is None or visit.points > best_visit["points"]):
                    best_visit = record
                if visit.outcome == "checkout" and (best_checkout is None or visit.points > best_checkout["points"]):
                    best_checkout = record

            leg_score = {
                **_scoring(leg_points, leg_darts),
                "leg": index, "completed": completed, "finished": player_id in leg.finish_order,
                "won": leg_won, "finished_at": match.leg_finished_at[index - 1],
            }
            if mode == "clock":
                leg_score["time_ms"] = leg.times.get(player_id)
            leg_history.append(leg_score)
            if mode == "x01" and completed and leg_darts and (best_leg is None or leg_score["average"] > best_leg["average"]):
                best_leg = {**leg_score, "match_id": match.id}
            counts["points"] += leg_points
            counts["darts_thrown"] += leg_darts
            counts["legs_finished"] += int(completed and not solo)
            counts["leg_wins"] += int(leg_won)

        totals.update(counts)
        if mode == "x01":
            by_format[game.rules.startScore].update(counts)
        else:
            other_modes.setdefault(mode, Counter()).update(counts)
        match_history.append({
            "mode": mode,
            "id": match.id, "start_score": game.rules.startScore, "finished_at": match.finished_at,
            "updated_at": match.updated_at, "won": won, "draw": drew,
            **_scoring(counts["points"], counts["darts_thrown"]),
            "legs": leg_history,
        })

    classic = sum(by_format.values(), Counter())
    hits = totals["darts_thrown"] - totals["misses"]
    field_summary = []
    for field in DART_FIELDS:
        singles, doubles, triples = (fields[field, multiplier] for multiplier in (1, 2, 3))
        count = singles + doubles + triples
        field_summary.append({
            "field": field, "single": singles, "double": doubles, "triple": triples, "hits": count,
            "percent_of_darts": _percentage(count, totals["darts_thrown"]),
        })
    multipliers = []
    for multiplier in (1, 2, 3):
        count = sum(fields[field, multiplier] for field in DART_FIELDS)
        multipliers.append({"multiplier": multiplier, "hits": count, "percent_of_hits": _percentage(count, hits)})

    return {
        "player_id": player_id,
        "summary": {
            **_summary(totals), "hits": hits,
            "points": classic["points"],
            "average": _scoring(classic["points"], classic["darts_thrown"])["average"],
            "hit_rate": _percentage(hits, totals["darts_thrown"]),
            "best_leg": best_leg, "best_visit": best_visit, "highest_checkout": best_checkout,
        },
        "by_format": [{"start_score": start_score, **_summary(counts)} for start_score, counts in by_format.items()],
        "other_modes": [{"mode": mode, "matches": counts["matches"], "match_wins": counts["match_wins"]}
                        for mode, counts in other_modes.items()],
        "fields": field_summary,
        "multipliers": multipliers,
        "matches": match_history,
    }
