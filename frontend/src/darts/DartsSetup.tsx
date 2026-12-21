import { useState } from 'react';
import type { Profile } from '../types';
import { LEG_COUNTS, START_SCORES, type DartsGame, type DartsPlayer, type DartsRules } from './game';

type Props = {
  activeProfile: Profile;
  profiles: Profile[];
  previousGame: DartsGame | null;
  onStart: (game: DartsGame) => void;
  onResume: () => void;
};

function nameKey(name: string) {
  return name.trim().toLocaleLowerCase('pl-PL');
}

function playerOptions(active: Profile, profiles: Profile[], previous: DartsPlayer[]) {
  const players = [active, ...profiles.filter((profile) => profile.id !== active.id)]
    .map((profile) => ({ id: `profile:${profile.id}`, name: profile.username }));
  for (const name of ['Antek', 'Julka']) {
    if (!players.some((player) => nameKey(player.name) === nameKey(name))) {
      players.push({ id: `local:${nameKey(name)}`, name });
    }
  }
  return [...players, ...previous.filter((player) => player.id.startsWith('guest:'))];
}

export function DartsSetup({ activeProfile, profiles, previousGame, onStart, onResume }: Props) {
  const [players, setPlayers] = useState(() => playerOptions(activeProfile, profiles, previousGame?.players ?? []));
  const [selected, setSelected] = useState(() => (previousGame?.players ?? players.slice(0, 2)).map((player) => player.id));
  const [rules, setRules] = useState<DartsRules>(previousGame?.rules ?? {
    startScore: 501, legCount: 3, doubleIn: false, doubleOut: true, legEnd: 'first',
  });
  const [guestName, setGuestName] = useState('');
  const [guestError, setGuestError] = useState('');
  const selectedPlayers = players.filter((player) => selected.includes(player.id));

  function addGuest() {
    const name = guestName.trim();
    if (!name) return;
    if (players.some((player) => nameKey(player.name) === nameKey(name))) {
      setGuestError('Gracz o tej nazwie jest już na liście.');
      return;
    }
    const player = { id: `guest:${nameKey(name)}`, name };
    setPlayers((current) => [...current, player]);
    setSelected((current) => [...current, player.id]);
    setGuestName('');
    setGuestError('');
  }

  return (
    <form className="darts-setup" onSubmit={(event) => {
      event.preventDefault();
      if (selectedPlayers.length) onStart({ rules, players: selectedPlayers, legs: [[]], draft: [] });
    }}>
      <section className="panel darts-panel" aria-labelledby="darts-rules-heading">
        <h2 id="darts-rules-heading">Zasady gry</h2>
        <fieldset className="darts-fieldset">
          <legend>Punkty na start</legend>
          <div className="darts-segments">
            {START_SCORES.map((startScore) => (
              <button key={startScore} type="button" className="darts-button" aria-pressed={rules.startScore === startScore}
                onClick={() => setRules({ ...rules, startScore })}>{startScore}</button>
            ))}
          </div>
        </fieldset>
        <div className="darts-fields">
          <label>Liczba legów
            <select value={rules.legCount} onChange={(event) => setRules({ ...rules, legCount: Number(event.target.value) as DartsRules['legCount'] })}>
              {LEG_COUNTS.map((count) => <option key={count} value={count}>{count}</option>)}
            </select>
          </label>
          <label>Zakończenie lega
            <select value={rules.legEnd} onChange={(event) => setRules({ ...rules, legEnd: event.target.value === 'all' ? 'all' : 'first' })}>
              <option value="first">Pierwszy gracz zamknie</option>
              <option value="all">Wszyscy zamkną</option>
            </select>
          </label>
        </div>
        <label className="darts-check">
          <input type="checkbox" checked={rules.doubleIn} onChange={(event) => setRules({ ...rules, doubleIn: event.target.checked })} />
          <span>Start od podwójnej <small>Double-in</small></span>
        </label>
        <label className="darts-check">
          <input type="checkbox" checked={rules.doubleOut} onChange={(event) => setRules({ ...rules, doubleOut: event.target.checked })} />
          <span>Zejście podwójną <small>Double-out</small></span>
        </label>
      </section>

      <section className="panel darts-panel" aria-labelledby="darts-players-heading">
        <h2 id="darts-players-heading">Gracze</h2>
        <div className="darts-player-options">
          {players.map((player) => (
            <label className="darts-check" key={player.id}>
              <input type="checkbox" checked={selected.includes(player.id)} onChange={(event) => {
                const checked = event.target.checked;
                setSelected((current) => checked ? [...current, player.id] : current.filter((id) => id !== player.id));
              }} />
              <span>{player.name}{player.id.startsWith('guest:') && <small>Gość</small>}</span>
            </label>
          ))}
        </div>
        <label className="darts-guest-label" htmlFor="darts-guest">Gracz tylko do Darta</label>
        <div className="darts-guest">
          <input id="darts-guest" value={guestName} maxLength={40} placeholder="Imię lub pseudonim"
            onChange={(event) => { setGuestName(event.target.value); setGuestError(''); }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); addGuest(); }
            }} />
          <button type="button" className="darts-button" onClick={addGuest} disabled={!guestName.trim()}>Dodaj gracza</button>
        </div>
        {guestError && <p className="darts-error" role="alert">{guestError}</p>}
      </section>

      <div className="darts-setup-actions">
        {previousGame && <button className="darts-button" type="button" onClick={onResume}>Wróć do gry</button>}
        <button className="darts-button darts-primary" type="submit" disabled={!selectedPlayers.length}>Rozpocznij grę</button>
      </div>
    </form>
  );
}
