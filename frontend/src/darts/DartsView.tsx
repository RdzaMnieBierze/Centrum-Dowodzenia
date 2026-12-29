import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../api';
import type { Profile } from '../types';
import { DartsBoard } from './DartsBoard';
import { DartsLobby } from './DartsLobby';
import { DartsSetup } from './DartsSetup';
import { DartsStatsView } from './DartsStatsView';
import { DartsTraining } from './DartsTraining';
import { dartLabel, gameLabel, replayGame, type Dart, type DartsGame, type DartsPlayer } from './game';
import { clearLegacyGame, lastMatchId, legacyMatchId, newMatchId, readLegacyGame, rememberMatch, storeDraft, storedDraft } from './session';
import type { DartsMatch, DartsMatchSummary } from './types';
import './darts.css';

type MatchSave = { id: string; revision: number; game: DartsGame; imported?: boolean };

function message(error: unknown) {
  return error instanceof Error ? error.message : 'Nie udało się połączyć z Dartem';
}

export default function DartsView({ activeProfile }: { activeProfile: Profile }) {
  const profile = String(activeProfile.id);
  const [screen, setScreen] = useState<'lobby' | 'setup' | 'board' | 'stats' | 'training'>('lobby');
  const [players, setPlayers] = useState<DartsPlayer[]>([]);
  const [matches, setMatches] = useState<DartsMatchSummary[]>([]);
  const [match, setMatch] = useState<DartsMatch | null>(null);
  const [draft, setDraft] = useState<Dart[]>([]);
  const [legacy, setLegacy] = useState(() => readLegacyGame(profile));
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [retry, setRetry] = useState<MatchSave | null>(null);
  const [conflict, setConflict] = useState<string | null>(null);
  const writing = useRef(false);
  const game = match && { ...match.game, draft };
  const progress = game && replayGame(game);
  const blocked = loading || saving || !!retry || !!conflict;

  const openSaved = useCallback((saved: DartsMatch) => {
    const restored = storedDraft(profile, saved);
    setMatch(saved);
    setDraft(restored.draft);
    setScreen('board');
    rememberMatch(profile, saved.id);
    setNotice(restored.stale.length
      ? `Wczytano nowszy zapis. Lotki ze szkicu poprzedniej wersji: ${restored.stale.map(dartLabel).join(' · ')}.` : '');
  }, [profile]);

  const loadLobby = useCallback(async (resume = false) => {
    setLoading(true);
    setError('');
    try {
      const [roster, history] = await Promise.all([api.dartsPlayers(), api.dartsMatches()]);
      setPlayers([...roster].sort((a, b) => Number(b.id === `profile:${profile}`) - Number(a.id === `profile:${profile}`)));
      setMatches(history);
      const last = resume ? lastMatchId(profile) : null;
      if (last && history.some((item) => item.id === last)) openSaved(await api.dartsMatch(last));
    } catch (failure) {
      setError(message(failure));
    } finally {
      setLoading(false);
    }
  }, [openSaved, profile]);

  useEffect(() => {
    window.scrollTo(0, 0);
    void loadLobby(true);
  }, [loadLobby]);

  async function openMatch(id: string) {
    setLoading(true);
    setError('');
    try {
      openSaved(await api.dartsMatch(id));
      setConflict(null);
      setRetry(null);
      window.scrollTo(0, 0);
    } catch (failure) {
      setError(message(failure));
    } finally {
      setLoading(false);
    }
  }

  function showLobby() {
    rememberMatch(profile, null);
    setScreen('lobby');
    setRetry(null);
    setConflict(null);
    setNotice('');
    window.scrollTo(0, 0);
    void loadLobby();
  }

  async function deleteMatch(item: DartsMatchSummary) {
    if (blocked || writing.current) return;
    const names = item.players.map((player) => player.name).join(' · ');
    const date = new Date(item.updated_at).toLocaleString('pl-PL');
    if (!window.confirm(`Usunąć mecz ${names} (${gameLabel(item.rules)}, ${date})? Wynik zniknie na stałe z historii i statystyk wszystkich graczy.`)) return;
    writing.current = true;
    setLoading(true);
    setError('');
    setNotice('');
    try {
      await api.deleteDartsMatch(item.id, item.revision);
      storeDraft(profile, item, []);
      if (lastMatchId(profile) === item.id) rememberMatch(profile, null);
      if (match?.id === item.id) {
        setMatch(null);
        setDraft([]);
      }
      setMatches((current) => current.filter(({ id }) => id !== item.id));
      setNotice('Mecz usunięty.');
    } catch (failure) {
      if (failure instanceof ApiError && (failure.status === 404 || failure.status === 409)) await loadLobby();
      setError(message(failure));
    } finally {
      writing.current = false;
      setLoading(false);
    }
  }

  async function addGuest(name: string) {
    const player = await api.createDartsGuest(name);
    setPlayers((current) => current.some((item) => item.id === player.id) ? current : [...current, player]);
    return player;
  }

  async function save(change: MatchSave) {
    if (writing.current) return;
    writing.current = true;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const saved = await api.saveDartsMatch(change.id, {
        revision: change.revision,
        rules: change.game.rules,
        playerIds: change.game.players.map(({ id }) => id),
        legs: change.game.legs,
      });
      const draftStored = storeDraft(profile, saved, change.game.draft);
      openSaved(saved);
      setDraft(change.game.draft);
      setRetry(null);
      setConflict(null);
      if (change.imported) {
        if (draftStored || !change.game.draft.length) {
          clearLegacyGame(profile);
          setLegacy(null);
        }
        setNotice(draftStored ? 'Gra jest zapisana w Centrum.' : 'Mecz zapisano. Szkic kolejki pozostał w przeglądarce.');
      }
      if (change.revision === 0) window.scrollTo(0, 0);
    } catch (failure) {
      setError(message(failure));
      if (failure instanceof ApiError && failure.status === 409) {
        setConflict(change.id);
        setRetry(null);
      } else {
        setRetry(failure instanceof ApiError && failure.status < 500 ? null : change);
      }
    } finally {
      writing.current = false;
      setSaving(false);
    }
  }

  async function importLegacy() {
    if (!legacy || blocked) return;
    setLoading(true);
    setError('');
    try {
      const mapped = new Map<string, DartsPlayer>();
      for (const previous of legacy.players) {
        const byName = previous.id.startsWith('local:')
          ? players.find((player) => player.id.startsWith('profile:') && player.name.toLocaleLowerCase('pl-PL') === previous.name.toLocaleLowerCase('pl-PL'))
          : undefined;
        const player = players.find(({ id }) => id === previous.id) ?? byName ?? await addGuest(previous.name);
        mapped.set(previous.id, player);
      }
      const game = {
        ...legacy,
        players: legacy.players.map((player) => mapped.get(player.id)!),
        legs: legacy.legs.map((leg) => leg.map((turn) => ({ ...turn, playerId: mapped.get(turn.playerId)!.id }))),
      };
      await save({ id: legacyMatchId(profile), revision: 0, game, imported: true });
    } catch (failure) {
      setError(message(failure));
    } finally {
      setLoading(false);
    }
  }

  function changeDraft(next: Dart[]) {
    if (!match || blocked) return;
    setDraft(next);
    if (!storeDraft(profile, match, next)) setNotice('Szkic kolejki jest dostępny w otwartej karcie.');
  }

  return (
    <main className="darts-page">
      <header className="darts-heading">
        <div className="darts-heading-copy">
          <p className="eyebrow">Podaplikacja</p>
          <h1>Dart</h1>
        </div>
        {(screen === 'board' || screen === 'stats' || screen === 'training') && <button className="darts-button" type="button" onClick={showLobby} disabled={loading || saving}>{screen === 'training' ? 'Mecze' : 'Lista meczów'}</button>}
      </header>
      {saving && <p className={game?.rules.mode === 'clock' ? 'darts-timer-saving' : 'darts-muted'} role="status">Zapisywanie meczu…</p>}
      {notice && <p className="darts-muted" role="status">{notice}</p>}
      {error && <div className="darts-save-error">
        <p className="darts-error" role="alert">{error}</p>
        {retry && <button className="darts-button" type="button" onClick={() => void save(retry)} disabled={saving}>Ponów zapis</button>}
        {conflict && <button className="darts-button" type="button" onClick={() => void openMatch(conflict)} disabled={loading}>Wczytaj aktualny wynik</button>}
        {(retry || conflict) && screen !== 'board' && <button className="darts-button" type="button" onClick={showLobby} disabled={loading || saving}>Pokaż mecze</button>}
      </div>}
      {screen === 'lobby' && <DartsLobby matches={matches} busy={blocked} canStart={players.length > 0} canImport={!!legacy}
        onStart={() => setScreen('setup')} onImport={() => void importLegacy()} onOpen={(id) => void openMatch(id)} onRefresh={() => void loadLobby()}
        onDelete={(item) => void deleteMatch(item)} onStatistics={() => { setScreen('stats'); window.scrollTo(0, 0); }}
        onTraining={() => { setScreen('training'); window.scrollTo(0, 0); }} />}
      {screen === 'stats' && <DartsStatsView onOpenMatch={(id) => void openMatch(id)} />}
      {screen === 'training' && <DartsTraining onPressure={() => {
        const player = players.find(({ id }) => id === `profile:${profile}`);
        if (!player || blocked) return;
        const pressureGame: DartsGame = {
          rules: { mode: 'x01', startScore: 301, legCount: 3, doubleIn: false, doubleOut: true, legEnd: 'first' },
          players: [player],
          legs: [[]],
          draft: [],
        };
        void save({ id: newMatchId(), revision: 0, game: pressureGame });
      }} />}
      {screen === 'setup' && <DartsSetup players={players} previousGame={game} saving={blocked}
        onAddGuest={addGuest} onStart={(next) => void save({ id: newMatchId(), revision: 0, game: next })} onBack={showLobby} />}
      {screen === 'board' && match && game && progress && <DartsBoard key={match.id} game={game} progress={progress}
        disabled={blocked} onDraftChange={changeDraft} onSave={(next) => void save({ id: match.id, revision: match.revision, game: next })}
        onSetup={() => { setScreen('setup'); window.scrollTo(0, 0); }} />}
    </main>
  );
}
