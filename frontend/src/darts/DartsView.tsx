import { useEffect, useState } from 'react';
import type { Profile } from '../types';
import { DartsBoard } from './DartsBoard';
import { DartsSetup } from './DartsSetup';
import { parseDartsGame, replayGame, type DartsGame } from './game';
import './darts.css';

export default function DartsView({ activeProfile, profiles }: { activeProfile: Profile; profiles: Profile[] }) {
  const storageKey = `centrum-darts-game-v1:${activeProfile.id}`;
  const [game, setGame] = useState(() => {
    try { return parseDartsGame(window.localStorage.getItem(storageKey)); } catch { return null; }
  });
  const [setup, setSetup] = useState(!game);
  const [storageFailed, setStorageFailed] = useState(false);
  const progress = game && replayGame(game);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);
  useEffect(() => {
    if (!game) return;
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(game));
      setStorageFailed(false);
    } catch {
      setStorageFailed(true);
    }
  }, [game, storageKey]);

  function startGame(next: DartsGame) {
    // shortcut: the browser keeps one match per profile until the match history is stored in the backend.
    if ((game?.draft.length || game?.legs.some((leg) => leg.length))
      && !window.confirm('Rozpocząć nową grę i zastąpić poprzedni wynik zapisany w tej przeglądarce?')) return;
    setGame(next);
    setSetup(false);
    window.scrollTo(0, 0);
  }

  return (
    <main className="darts-page">
      <header className="darts-heading">
        <h1>Dart</h1>
        <span className="darts-muted" role="status">{storageFailed ? 'Przeglądarka nie zapisała wyniku' : 'Ostatnia gra zapisywana w tej przeglądarce'}</span>
      </header>
      {setup || !game || !progress ? (
        <DartsSetup activeProfile={activeProfile} profiles={profiles} previousGame={game} onStart={startGame}
          onResume={() => setSetup(false)} />
      ) : (
        <DartsBoard game={game} progress={progress} onChange={setGame} onSetup={() => {
          setSetup(true);
          window.scrollTo(0, 0);
        }} />
      )}
    </main>
  );
}
