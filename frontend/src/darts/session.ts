import { isDart, parseDartsGame, type Dart } from './game';
import type { DartsMatch } from './types';

function read(key: string) {
  try { return window.localStorage.getItem(key); } catch { return null; }
}

function write(key: string, value: string | null) {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function newMatchId() {
  return Array.from(window.crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function readLegacyGame(profile: string) {
  return parseDartsGame(read(`centrum-darts-game-v1:${profile}`));
}

export function legacyMatchId(profile: string) {
  const key = `centrum-darts-import-v1:${profile}`;
  const saved = read(key);
  if (saved && /^[a-f0-9]{32}$/.test(saved)) return saved;
  const id = newMatchId();
  write(key, id);
  return id;
}

export function clearLegacyGame(profile: string) {
  if (write(`centrum-darts-game-v1:${profile}`, null)) write(`centrum-darts-import-v1:${profile}`, null);
}

export function lastMatchId(profile: string) {
  return read(`centrum-darts-open-match:${profile}`);
}

export function rememberMatch(profile: string, id: string | null) {
  write(`centrum-darts-open-match:${profile}`, id);
}

function draftKey(profile: string, matchId: string) {
  return `centrum-darts-draft:${profile}:${matchId}`;
}

export function storeDraft(profile: string, match: Pick<DartsMatch, 'id' | 'revision'>, darts: Dart[]) {
  return write(draftKey(profile, match.id), darts.length ? JSON.stringify({ revision: match.revision, darts }) : null);
}

export function storedDraft(profile: string, match: DartsMatch): { draft: Dart[]; stale: Dart[] } {
  try {
    const saved = JSON.parse(read(draftKey(profile, match.id)) ?? 'null');
    if (Array.isArray(saved?.darts) && saved.darts.length <= 3 && saved.darts.every(isDart)) {
      if (saved.revision !== match.revision) return { draft: [], stale: saved.darts };
      const restored = parseDartsGame(JSON.stringify({ ...match.game, draft: saved.darts }));
      if (restored) return { draft: restored.draft, stale: [] };
    }
  } catch {
    // A corrupt local draft can't replace a saved match.
  }
  return { draft: [], stale: [] };
}
