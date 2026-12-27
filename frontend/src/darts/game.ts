export const START_SCORES = [301, 501, 701] as const;
export const LEG_COUNTS = [1, 3, 5] as const;
export const DART_FIELDS = [...Array.from({ length: 20 }, (_, index) => index + 1), 25];

export type Multiplier = 1 | 2 | 3;
export type Dart = { field: number; multiplier: Multiplier };
export type DartsPlayer = { id: string; name: string };
export const MODES = { x01: 'X01', clock: 'Najszybsze kółko', colors: 'Kolory', bingo: 'Bingo' };
export type Mode = keyof typeof MODES;
export type Color = 'black' | 'white';
export const COLOR_NAMES = { black: 'Czarne', white: 'Białe' };
const blackFields = new Set([20, 18, 13, 10, 2, 3, 7, 8, 14, 12]);

export function matchesColor(dart: Dart, color: Color) {
  if (dart.field < 1 || dart.field > 20) return false;
  return (blackFields.has(dart.field) ? 'black' : 'white') === color;
}

export function dartColor({ field, multiplier }: Dart) {
  if (!field) return null;
  if (field === 25) return multiplier === 2 ? 'red' : 'green';
  const black = blackFields.has(field);
  if (multiplier === 1) return black ? 'black' : 'white';
  return black ? 'red' : 'green';
}

export function gameLabel(rules: DartsRules) {
  if (!rules.mode || rules.mode === 'x01') return String(rules.startScore);
  return rules.mode === 'colors' ? `Kolory · ${rules.startScore}` : MODES[rules.mode];
}

export function formatTime(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')},${String(Math.floor(ms / 10) % 100).padStart(2, '0')}`;
}

export type DartsRules = {
  mode?: Mode;
  startScore: typeof START_SCORES[number];
  legCount: typeof LEG_COUNTS[number];
  doubleIn: boolean;
  doubleOut: boolean;
  legEnd: 'first' | 'all';
};
export type DartsTurn = { playerId: string; darts: Dart[]; timeMs?: number | null };
export type DartsGame = {
  rules: DartsRules;
  players: DartsPlayer[];
  legs: DartsTurn[][];
  draws?: { colors: Color[]; cards: Dart[][]; singlesOnlyVisits?: number; overshootCheckoutVisits?: number }[];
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
  color?: Color;
  card?: Dart[];
  marks?: number[];
  startedAt?: number;
  elapsed?: number;
};

type Visit = {
  elapsed?: number;
  marks?: number[];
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

const rows = Array.from({ length: 5 }, (_, i) => Array.from({ length: 5 }, (_, j) => i * 5 + j));
const columns = rows.map((_, column) => rows.map((row) => row[column]));
const bingoLines = [...rows, ...columns,
  [0, 6, 12, 18, 24], [4, 8, 12, 16, 20]];

export function bingoLine(marks: number[]) {
  return bingoLines.find((line) => line.every((cell) => marks.includes(cell)));
}

export function scoreVisit(rules: DartsRules, score: Pick<PlayerScore, 'remaining' | 'opened' | 'color' | 'card' | 'marks'>, darts: Dart[], singlesOnly = false, allowOvershoot = false): Visit {
  if (rules.mode === 'bingo' || rules.mode === 'colors' || rules.mode === 'clock') {
    const marks = rules.mode === 'bingo' ? [...(score.marks ?? [])] : undefined;
    let points = 0;
    for (const [index, dart] of darts.entries()) {
      if (rules.mode === 'colors' && score.color && matchesColor(dart, score.color) && (!singlesOnly || dart.multiplier === 1)) {
        points += dart.field * dart.multiplier;
        if (points > score.remaining && !allowOvershoot) {
          return { remaining: score.remaining, opened: true, points: 0, marks, dartsUsed: index + 1, outcome: 'bust' };
        }
      }
      if (rules.mode === 'clock' && dart.field === 21 - score.remaining) points = 1;
      if (marks) {
        const cell = score.card?.findIndex((item) => item.field === dart.field && item.multiplier === dart.multiplier) ?? -1;
        if (cell >= 0 && !marks.includes(cell)) {
          marks.push(cell);
          points++;
        }
      }
      if (points >= score.remaining || (marks && bingoLine(marks))) {
        return { remaining: 0, opened: true, points, marks, dartsUsed: index + 1, outcome: 'checkout' };
      }
    }
    return { remaining: score.remaining - points, opened: true, points, marks, dartsUsed: darts.length, outcome: 'scored' };
  }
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
  if (rules.mode && rules.mode !== 'x01') return null;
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
  const race = rules.mode === 'clock';
  const draw = game.draws?.[legIndex];
  if (rules.mode === 'colors' && draw?.colors.length !== players.length) return null;
  if (rules.mode === 'bingo' && (draw?.cards.length !== players.length || draw.cards.some((card) => card.length !== 25))) return null;
  const scores: PlayerScore[] = players.map((player, index) => ({
    player, remaining: race ? 20 : rules.mode === 'bingo' ? 25 : rules.startScore,
    opened: rules.mode && rules.mode !== 'x01' ? true : !rules.doubleIn, points: 0, dartsThrown: 0,
    color: draw?.colors[index], card: draw?.cards[index],
  }));
  const finishOrder: DartsPlayer[] = [];
  const visits: Leg['visits'] = [];
  let lastIndex = (legIndex + players.length - 1) % players.length;
  const finishCount = !race && rules.legEnd === 'first' ? 1 : players.length;

  for (const turn of game.legs[legIndex]) {
    const index = players.findIndex((player) => player.id === turn.playerId);
    const score = scores[index];
    if (!score || !score.remaining || finishOrder.length >= finishCount) return null;

    let elapsed: number | undefined;
    if (race) {
      if (index !== (legIndex + finishOrder.length) % players.length || turn.timeMs == null
        || !Number.isSafeInteger(turn.timeMs) || turn.timeMs < 0) return null;
      if (score.startedAt === undefined) {
        if (turn.darts.length) return null;
        score.startedAt = turn.timeMs;
      } else {
        const [dart] = turn.darts;
        if (turn.darts.length !== 1 || dart.multiplier !== 1 || (dart.field && dart.field !== 21 - score.remaining)
          || turn.timeMs < (visits[visits.length - 1].timeMs ?? 0)) return null;
      }
      elapsed = turn.timeMs - score.startedAt;
    } else if (!turn.darts.length || turn.timeMs != null) return null;

    const visit = scoreVisit(
      rules, score, turn.darts,
      visits.length < (draw?.singlesOnlyVisits ?? 0),
      visits.length < (draw?.overshootCheckoutVisits ?? 0),
    );
    if (visit.dartsUsed !== turn.darts.length) return null;
    if (rules.mode && !race && rules.mode !== 'x01' && turn.darts.length < 3 && visit.outcome === 'scored') return null;
    score.marks = visit.marks;
    score.remaining = visit.remaining;
    score.opened = visit.opened;
    score.points += visit.points;
    score.dartsThrown += visit.dartsUsed;
    if (visit.outcome === 'checkout') score.elapsed = elapsed;
    visits.push({ ...turn, ...visit, elapsed, player: score.player });
    if (visit.outcome === 'checkout') finishOrder.push(score.player);
    lastIndex = index;
  }

  if (race) {
    finishOrder.sort((a, b) => scores[players.indexOf(a)].elapsed! - scores[players.indexOf(b)].elapsed!);
    const next = finishOrder.length < finishCount ? scores[(legIndex + finishOrder.length) % players.length] : null;
    return { scores, visits, finishOrder, next };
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
  if (game.draft.length && (game.rules.mode === 'clock' || !leg.next || scoreVisit(game.rules, leg.next, game.draft).dartsUsed !== game.draft.length)) {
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
      || (game.rules.mode !== undefined && !Object.keys(MODES).includes(game.rules.mode))
      || typeof game.rules.doubleIn !== 'boolean' || typeof game.rules.doubleOut !== 'boolean'
      || !['first', 'all'].includes(game.rules.legEnd)) return null;
    if (!Array.isArray(game.players) || !game.players.length
      || !game.players.every((player) => player && typeof player.id === 'string' && typeof player.name === 'string' && player.name.trim())
      || new Set(game.players.map(({ id }) => id)).size !== game.players.length) return null;
    if (!Array.isArray(game.legs) || game.legs.length > game.rules.legCount
      || !game.legs.every((leg) => Array.isArray(leg) && leg.every((turn) => turn && Array.isArray(turn.darts)
        && turn.darts.length <= 3 && turn.darts.every(isDart)))) return null;
    if (!Array.isArray(game.draft) || game.draft.length > 3 || !game.draft.every(isDart)) return null;
    if (game.rules.mode === 'colors') game.draws?.forEach((draw, index) => {
      if (draw.overshootCheckoutVisits === undefined) draw.overshootCheckoutVisits = game.legs[index]?.length ?? 0;
    });
    return replayGame(game) ? game : null;
  } catch {
    return null;
  }
}
