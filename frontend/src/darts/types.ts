import type { DartsGame, DartsPlayer, DartsRules, DartsTurn } from './game';

export type DartsMatch = {
  id: string;
  revision: number;
  game: Omit<DartsGame, 'draft'>;
  created_at: string;
  updated_at: string;
  finished_at: string | null;
  leg_finished_at: Array<string | null>;
  completed_legs: number;
  winner_ids: string[];
};

export type DartsMatchSummary = Omit<DartsMatch, 'game' | 'leg_finished_at'> & {
  players: DartsPlayer[];
  rules: DartsRules;
  current_leg: number;
};

export type DartsMatchWrite = {
  revision: number;
  rules: DartsRules;
  playerIds: string[];
  legs: DartsTurn[][];
};

type DartsScoring = {
  points: number;
  darts_thrown: number;
  average: number | null;
};

type DartsCounts = DartsScoring & {
  misses: number;
  matches: number;
  matches_finished: number;
  match_wins: number;
  match_draws: number;
  legs_finished: number;
  leg_wins: number;
  visits_60: number;
  visits_100: number;
  visits_140: number;
  visits_180: number;
};

type DartsLegScore = DartsScoring & {
  time_ms?: number | null;
  leg: number;
  completed: boolean;
  finished: boolean;
  won: boolean;
  finished_at: string | null;
};

type DartsVisitRecord = { match_id: string; leg: number; visit: number; points: number };

export type DartsStatistics = {
  player_id: string;
  summary: DartsCounts & {
    hits: number;
    hit_rate: number | null;
    best_leg: (DartsLegScore & { match_id: string }) | null;
    best_visit: DartsVisitRecord | null;
    highest_checkout: DartsVisitRecord | null;
  };
  by_format: Array<DartsCounts & { start_score: DartsRules['startScore'] }>;
  other_modes?: Array<{ mode: NonNullable<DartsRules['mode']>; matches: number; match_wins: number }>;
  fields: Array<{ field: number; single: number; double: number; triple: number; hits: number; percent_of_darts: number | null }>;
  multipliers: Array<{ multiplier: number; hits: number; percent_of_hits: number | null }>;
  matches: Array<DartsScoring & {
    mode?: DartsRules['mode'];
    id: string;
    start_score: DartsRules['startScore'];
    finished_at: string | null;
    updated_at: string;
    won: boolean;
    draw: boolean;
    legs: DartsLegScore[];
  }>;
};

export type DartsTrainingDrillId = 'twenty' | 'clock' | 'scoring' | 'doubles' | 'checkouts';
export type DartsTrainingThrow = { round: number; dart: import('./game').Dart };
export type DartsTrainingSession = {
  id: string;
  revision: number;
  drill_id: DartsTrainingDrillId;
  throws: DartsTrainingThrow[];
  created_at: string;
  updated_at: string;
  completed_at: string | null;
};
export type DartsTrainingSessionWrite = {
  revision: number;
  drill_id: DartsTrainingDrillId;
  throws: DartsTrainingThrow[];
  completed: boolean;
};
