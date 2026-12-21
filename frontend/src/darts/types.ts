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
