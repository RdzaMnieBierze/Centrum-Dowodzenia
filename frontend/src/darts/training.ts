import type { Dart } from './game';
import type { DartsTrainingDrillId, DartsTrainingSession, DartsTrainingThrow } from './types';

export type Drill = {
  id: DartsTrainingDrillId;
  title: string;
  subtitle: string;
  description: string;
  dose: string;
  focus: string;
};

export const DOUBLES_TARGETS = [20, 16, 10, 8, 4, 2] as const;
export const CHECKOUT_TARGETS = [40, 32, 61, 81, 100] as const;

export const TRAINING_DRILLS: Drill[] = [
  {
    id: 'twenty',
    title: 'Celność na 20',
    subtitle: 'Kontrola grupowania i trafień',
    description: 'Rzuć 30 lotek w pole 20. Liczy się każda jego część; wynik rozbije się na single, double i triple.',
    dose: '30 lotek',
    focus: 'Celuj spokojnie w środek pola 20.',
  },
  {
    id: 'clock',
    title: 'Dookoła zegara',
    subtitle: 'Kolejno pola od 1 do 20',
    description: 'Zacznij od pola 1. Trafienie dowolnym mnożnikiem przesuwa Cię na następny numer.',
    dose: '1 → 20',
    focus: 'Jedno trafienie wystarczy, żeby przejść dalej.',
  },
  {
    id: 'scoring',
    title: 'Punktowanie',
    subtitle: 'Naprzemiennie T20 i T19',
    description: 'Wykonaj 10 trzylotkowych kolejek. W nieparzystych celuj w T20, w parzystych w T19.',
    dose: '10 kolejek',
    focus: 'Patrz na średnią kolejki i liczbę wizyt 60+.',
  },
  {
    id: 'doubles',
    title: 'Obwód podwójnych',
    subtitle: 'D20 · D16 · D10 · D8 · D4 · D2',
    description: 'Masz do trzech lotek na każde podwójne. Po trzech próbach przechodzisz do kolejnego pola.',
    dose: '6 pól · 18 lotek',
    focus: 'Zalicza się wyłącznie właściwy double.',
  },
  {
    id: 'checkouts',
    title: 'Zejścia',
    subtitle: '40 · 32 · 61 · 81 · 100',
    description: 'Każde zejście zamknij w maksymalnie trzech lotkach, kończąc doublem. Bust kończy próbę tego zejścia.',
    dose: '5 zejść',
    focus: 'Zaplanuj prostą drogę do ulubionego double’a.',
  },
];

export function dartPoints(dart: Dart) {
  return dart.field * dart.multiplier;
}

export function clockTarget(throws: DartsTrainingThrow[]) {
  let target = 1;
  for (const item of throws) {
    if (item.round === target - 1 && item.dart.field === target) target += 1;
  }
  return target;
}

export type CheckoutProgress = {
  round: number;
  remaining: number;
  dartsUsed: number;
  completed: number;
  hits: number;
  total: number;
};

export function checkoutProgress(throws: DartsTrainingThrow[]): CheckoutProgress {
  let completed = 0;
  let hits = 0;
  for (let round = 0; round < CHECKOUT_TARGETS.length; round += 1) {
    const roundThrows = throws.filter((item) => item.round === round);
    let remaining: number = CHECKOUT_TARGETS[round];
    let dartsUsed = 0;
    let closed = false;
    let hit = false;
    for (const { dart } of roundThrows.slice(0, 3)) {
      dartsUsed += 1;
      const next = remaining - dartPoints(dart);
      if (next === 0 && dart.multiplier === 2) {
        closed = true;
        hit = true;
        break;
      }
      if (next <= 0 || next === 1) {
        closed = true;
        break;
      }
      remaining = next;
    }
    if (dartsUsed >= 3) closed = true;
    if (!closed) return { round, remaining, dartsUsed, completed, hits, total: CHECKOUT_TARGETS.length };
    completed += 1;
    if (hit) hits += 1;
  }
  return { round: CHECKOUT_TARGETS.length, remaining: 0, dartsUsed: 0, completed, hits, total: CHECKOUT_TARGETS.length };
}

export function nextTrainingRound(drillId: DartsTrainingDrillId, throws: DartsTrainingThrow[]) {
  if (drillId === 'twenty') return 0;
  if (drillId === 'clock') return Math.min(20, clockTarget(throws) - 1);
  if (drillId === 'scoring') return Math.min(9, Math.floor(throws.length / 3));
  if (drillId === 'doubles') return Math.min(DOUBLES_TARGETS.length - 1, Math.floor(throws.length / 3));
  return Math.min(CHECKOUT_TARGETS.length - 1, checkoutProgress(throws).round);
}

export function trainingComplete(drillId: DartsTrainingDrillId, throws: DartsTrainingThrow[]) {
  if (drillId === 'twenty') return throws.length >= 30;
  if (drillId === 'clock') return clockTarget(throws) > 20;
  if (drillId === 'scoring') return throws.length >= 30;
  if (drillId === 'doubles') return throws.length >= 18;
  return checkoutProgress(throws).completed >= CHECKOUT_TARGETS.length;
}

export function drillName(id: DartsTrainingDrillId) {
  return TRAINING_DRILLS.find((drill) => drill.id === id)?.title ?? 'Trening';
}

export function sessionSummary(session: DartsTrainingSession) {
  const { drill_id: id, throws } = session;
  const dartCount = throws.length;
  if (id === 'twenty') {
    const hits = throws.filter(({ dart }) => dart.field === 20).length;
    const triples = throws.filter(({ dart }) => dart.field === 20 && dart.multiplier === 3).length;
    return `${hits}/${dartCount} trafień w 20 · ${triples} × T20`;
  }
  if (id === 'clock') {
    const target = clockTarget(throws);
    return target > 20 ? `Komplet w ${dartCount} lotkach` : `Pole ${target} z 20 · ${dartCount} lotek`;
  }
  if (id === 'scoring') {
    const totals = Array.from({ length: 10 }, (_, round) =>
      throws.filter((item) => item.round === round).reduce((sum, item) => sum + dartPoints(item.dart), 0));
    const average = totals.length ? totals.reduce((sum, value) => sum + value, 0) / totals.length : 0;
    const highVisits = totals.filter((value) => value >= 60).length;
    return `${Math.round(average)} pkt/kolejkę · ${highVisits} wizyt 60+`;
  }
  if (id === 'doubles') {
    const hits = DOUBLES_TARGETS.filter((target, round) =>
      throws.some((item) => item.round === round && item.dart.field === target && item.dart.multiplier === 2)).length;
    return `${hits}/${DOUBLES_TARGETS.length} podwójnych · ${dartCount} lotek`;
  }
  const progress = checkoutProgress(throws);
  return `${progress.hits}/${progress.completed || progress.total} zejść · ${dartCount} lotek`;
}

export function completedDrillCount(sessions: DartsTrainingSession[], drillId: DartsTrainingDrillId) {
  return sessions.filter((session) => session.drill_id === drillId && !!session.completed_at).length;
}
