export const START_SCORES = [301, 501, 701] as const;
export const LEG_COUNTS = [1, 3, 5] as const;
export const DART_FIELDS = [...Array.from({ length: 20 }, (_, index) => index + 1), 25];

export type Multiplier = 1 | 2 | 3;
export type Dart = { field: number; multiplier: Multiplier };
export type DartsPlayer = { id: string; name: string };
export type DartsRules = {
  startScore: typeof START_SCORES[number];
  legCount: typeof LEG_COUNTS[number];
  doubleIn: boolean;
  doubleOut: boolean;
  legEnd: 'first' | 'all';
};
export type DartsTurn = { playerId: string; darts: Dart[] };
export type DartsGame = {
  rules: DartsRules;
  players: DartsPlayer[];
  legs: DartsTurn[][];
  draft: Dart[];
};

export function legsToWin(legCount: DartsRules['legCount']) {
  return Math.floor(legCount / 2) + 1;
}

export function shufflePlayers(ids: string[]) {
  const order = [...ids];
  for (let index = 0; index < order.length - 1; index += 1) {
    // Always give another player the first throw, even in a two-player match.
    const start = index === 0 ? 1 : index;
    const pick = start + Math.floor(Math.random() * (order.length - start));
    [order[index], order[pick]] = [order[pick], order[index]];
  }
  return order;
}

type PlayerScore = {
  player: DartsPlayer;
  remaining: number;
  opened: boolean;
  points: number;
  dartsThrown: number;
};

type Visit = {
  remaining: number;
  opened: boolean;
  points: number;
  dartsUsed: number;
  outcome: 'scored' | 'bust' | 'checkout';
};

type Leg = {
  scores: PlayerScore[];
  visits: (DartsTurn & Visit & { player: DartsPlayer })[];
  finishOrder: DartsPlayer[];
  next: PlayerScore | null;
};

export function scoreVisit(rules: DartsRules, score: Pick<PlayerScore, 'remaining' | 'opened'>, darts: Dart[]): Visit {
  let { remaining, opened } = score;
  for (const [index, dart] of darts.entries()) {
    if (!opened && dart.multiplier !== 2) continue;
    opened = true;
    remaining -= dart.field * dart.multiplier;

    if (remaining < 0 || (rules.doubleOut && (remaining === 1 || (remaining === 0 && dart.multiplier !== 2)))) {
      return { remaining: score.remaining, opened: score.opened, points: 0, dartsUsed: index + 1, outcome: 'bust' };
    }
    if (remaining === 0) {
      return { remaining, opened, points: score.remaining, dartsUsed: index + 1, outcome: 'checkout' };
    }
  }
  return { remaining, opened, points: score.remaining - remaining, dartsUsed: darts.length, outcome: 'scored' };
}

const checkoutFields = [...DART_FIELDS.filter((field) => field !== 25).reverse(), 25];
const checkoutDarts = ([1, 3, 2] as const).flatMap((multiplier) =>
  checkoutFields.filter((field) => field !== 25 || multiplier !== 3).map((field) => ({ field, multiplier })),
);
const preferredDoubles = [16, 20, 18, 8, 12, 10, 14, 6, 4, 2];
const setupDarts = checkoutDarts.filter((dart) =>
  (dart.multiplier === 1 && dart.field <= 20) || (dart.multiplier === 3 && dart.field >= 10),
);
const openingDarts = [...checkoutDarts].sort((a, b) => Number(b.multiplier === 3) - Number(a.multiplier === 3));

export function suggestCheckout(rules: DartsRules, preview: Visit, dartsLeft: number): Dart[] | null {
  const maxFinish = rules.doubleOut ? 50 : 60;

  function findRoute(score: Visit, limit: number): Dart[] | null {
    if (score.remaining > (limit - 1) * 60 + maxFinish) return null;
    if (limit === 2 && rules.doubleOut && score.opened) {
      for (const field of preferredDoubles) {
        const setup = setupDarts.find((dart) => dart.field * dart.multiplier === score.remaining - 2 * field);
        if (setup) return [setup, { field, multiplier: 2 }];
      }
    }

    for (const dart of limit === 3 ? openingDarts : checkoutDarts) {
      if (!score.opened && dart.multiplier !== 2) continue;
      if (limit === 1 && dart.field * dart.multiplier !== score.remaining) continue;

      const next = scoreVisit(rules, score, [dart]);
      if (next.outcome === 'checkout') return [dart];
      if (limit > 1 && next.outcome === 'scored') {
        const rest = findRoute(next, limit - 1);
        if (rest) return [dart, ...rest];
      }
    }
    return null;
  }

  if (preview.outcome !== 'scored') return null;
  for (let limit = 1; limit <= dartsLeft; limit += 1) {
    const route = findRoute(preview, limit);
    if (route) return route;
  }
  return null;
}

function replayLeg(game: DartsGame, legIndex: number): Leg | null {
  const { players, rules } = game;
  const scores: PlayerScore[] = players.map((player) => ({
    player, remaining: rules.startScore, opened: !rules.doubleIn, points: 0, dartsThrown: 0,
  }));
  const finishOrder: DartsPlayer[] = [];
  const visits: Leg['visits'] = [];
  let lastIndex = (legIndex + players.length - 1) % players.length;
  const finishCount = rules.legEnd === 'first' ? 1 : players.length;

  for (const turn of game.legs[legIndex]) {
    const index = players.findIndex((player) => player.id === turn.playerId);
    const score = scores[index];
    if (!score || !score.remaining || finishOrder.length >= finishCount) return null;

    const visit = scoreVisit(rules, score, turn.darts);
    if (visit.dartsUsed !== turn.darts.length) return null;
    score.remaining = visit.remaining;
    score.opened = visit.opened;
    score.points += visit.points;
    score.dartsThrown += visit.dartsUsed;
    visits.push({ ...turn, ...visit, player: score.player });
    if (visit.outcome === 'checkout') finishOrder.push(score.player);
    lastIndex = index;
  }

  const next = finishOrder.length >= finishCount ? null : (
    [...scores.slice(lastIndex + 1), ...scores.slice(0, lastIndex + 1)].find((score) => score.remaining > 0) ?? null
  );
  return { scores, visits, finishOrder, next };
}

export function replayGame(game: DartsGame) {
  const legs: Leg[] = [];
  for (let index = 0; index < game.legs.length; index += 1) {
    const leg = replayLeg(game, index);
    if (!leg || (leg.next && index < game.legs.length - 1)) return null;
    legs.push(leg);
  }
  const leg = legs[legs.length - 1];
  if (!leg) return null;
  const totals = game.players.map((player, index) => ({
    player,
    points: legs.reduce((sum, item) => sum + item.scores[index].points, 0),
    dartsThrown: legs.reduce((sum, item) => sum + item.scores[index].dartsThrown, 0),
    wins: legs.filter((item) => !item.next && item.finishOrder[0]?.id === player.id).length,
  }));
  if (game.draft.length && (!leg.next || scoreVisit(game.rules, leg.next, game.draft).dartsUsed !== game.draft.length)) {
    return null;
  }
  const target = legsToWin(game.rules.legCount);
  const finished = !leg.next && (legs.length === game.rules.legCount || totals.some(({ wins }) => wins >= target));
  return { leg, legs, totals, finished };
}

export function average(points: number, dartsThrown: number) {
  return dartsThrown ? 3 * points / dartsThrown : null;
}

export function dartLabel(dart: Dart) {
  if (!dart.field) return 'Pudło';
  if (dart.field === 25 && dart.multiplier === 2) return 'Bull';
  return `${dart.multiplier === 2 ? 'D' : dart.multiplier === 3 ? 'T' : ''}${dart.field}`;
}

export function isDart(dart: Dart) {
  return dart && (dart.field === 0 || DART_FIELDS.includes(dart.field)) && [1, 2, 3].includes(dart.multiplier)
    && (dart.field !== 0 || dart.multiplier === 1) && (dart.field !== 25 || dart.multiplier !== 3);
}

export function parseDartsGame(raw: string | null): DartsGame | null {
  try {
    const game: DartsGame | null = raw ? JSON.parse(raw) : null;
    if (!game || !START_SCORES.includes(game.rules?.startScore) || !LEG_COUNTS.includes(game.rules.legCount)
      || typeof game.rules.doubleIn !== 'boolean' || typeof game.rules.doubleOut !== 'boolean'
      || !['first', 'all'].includes(game.rules.legEnd)) return null;
    if (!Array.isArray(game.players) || !game.players.length
      || !game.players.every((player) => player && typeof player.id === 'string' && typeof player.name === 'string' && player.name.trim())
      || new Set(game.players.map(({ id }) => id)).size !== game.players.length) return null;
    if (!Array.isArray(game.legs) || game.legs.length > game.rules.legCount
      || !game.legs.every((leg) => Array.isArray(leg) && leg.every((turn) => turn && Array.isArray(turn.darts)
        && turn.darts.length > 0 && turn.darts.length <= 3 && turn.darts.every(isDart)))) return null;
    if (!Array.isArray(game.draft) || game.draft.length > 3 || !game.draft.every(isDart)) return null;
    return replayGame(game) ? game : null;
  } catch {
    return null;
  }
}
