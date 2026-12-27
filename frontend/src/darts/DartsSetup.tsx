import { useState } from 'react';
import { LEG_COUNTS, MODES, START_SCORES, legsToWin, shufflePlayers, type DartsGame, type DartsPlayer, type DartsRules, type Mode } from './game';

type Props = {
  players: DartsPlayer[];
  previousGame: DartsGame | null;
  saving: boolean;
  onAddGuest: (name: string) => Promise<DartsPlayer>;
  onStart: (game: DartsGame) => void;
  onBack: () => void;
};

function nameKey(name: string) {
  return name.trim().toLocaleLowerCase('pl-PL');
}

export function DartsSetup({ players, previousGame, saving, onAddGuest, onStart, onBack }: Props) {
  const [selected, setSelected] = useState(() => {
    const previous = previousGame?.players.filter((item) => players.some((player) => player.id === item.id));
    const defaults = players.filter((player) => player.id.startsWith('profile:')).slice(0, 2);
    return (previous?.length ? previous : defaults).map((player) => player.id);
  });
  const [rules, setRules] = useState<DartsRules>(previousGame?.rules ?? {
    startScore: 501, legCount: 3, doubleIn: false, doubleOut: true, legEnd: 'first',
  });
  const mode = rules.mode ?? 'x01';
  const solo = mode === 'clock';
  const [runnerId, setRunnerId] = useState<string>();
  const runner = runnerId ?? selected[0] ?? players[0]?.id;
  const playerIds = solo ? [runner] : selected;
  const [guestName, setGuestName] = useState('');
  const [guestError, setGuestError] = useState('');
  const [addingGuest, setAddingGuest] = useState(false);
  const selectedPlayers = playerIds.map((id) => players.find((player) => player.id === id)).filter((player) => player !== undefined);

  async function addGuest() {
    const name = guestName.trim();
    if (!name || addingGuest || saving) return;
    setAddingGuest(true);
    setGuestError('');
    try {
      const player = players.find((item) => item.id.startsWith('guest:') && nameKey(item.name) === nameKey(name)) ?? await onAddGuest(name);
      if (solo) setRunnerId(player.id);
      else setSelected((current) => current.includes(player.id) ? current : [...current, player.id]);
      setGuestName('');
    } catch (error) {
      setGuestError(error instanceof Error ? error.message : 'Nie udało się dodać gracza');
    } finally {
      setAddingGuest(false);
    }
  }

  return (
    <form className="darts-setup" onSubmit={(event) => {
      event.preventDefault();
      if (!selectedPlayers.length || saving || addingGuest) return;
      onStart({
        rules: solo ? { ...rules, legCount: 1, legEnd: 'first' } : rules,
        players: selectedPlayers, legs: [[]], draft: [],
      });
    }}>
      <section className="panel darts-panel" aria-labelledby="darts-rules-heading">
        <h2 id="darts-rules-heading">Zasady gry</h2>
        <fieldset className="darts-fieldset">
          <legend>Tryb gry</legend>
          <div className="darts-segments darts-modes">
            {(Object.keys(MODES) as Mode[]).map((value) => (
              <button key={value} type="button" className="darts-button" aria-pressed={mode === value}
                onClick={() => setRules({ ...rules, mode: value })}>{MODES[value]}</button>
            ))}
          </div>
        </fieldset>
        {solo && <p className="darts-muted">
          Gra solo na czas. Uruchom stoper i trafiaj kolejno numery od 1 do 20. Trafienie 20 kończy próbę.
        </p>}
        {mode === 'colors' && <p className="darts-muted">
          W każdym legu losujesz czarne lub białe sektory. Liczą się też ich podwójne i potrójne pola.
          Zejdź dokładnie do zera. Przekroczenie celu kończy kolejkę bustem i zeruje zdobyte w niej punkty.
        </p>}
        {mode === 'bingo' && <p className="darts-muted">
          Rzucajcie na zmianę po 3 lotki. Traf dokładnie pola ze swojej planszy 5 × 5 i ułóż rząd, kolumnę lub przekątną.
          D oznacza podwójną, T potrójną.
        </p>}
        {(mode === 'x01' || mode === 'colors') && <fieldset className="darts-fieldset">
          <legend>{mode === 'colors' ? 'Cel punktowy' : 'Punkty na start'}</legend>
          <div className="darts-segments">
            {START_SCORES.map((startScore) => (
              <button key={startScore} type="button" className="darts-button" aria-pressed={rules.startScore === startScore}
                onClick={() => setRules({ ...rules, startScore })}>{startScore}</button>
            ))}
          </div>
        </fieldset>}
        {!solo && <>
          <div className="darts-fields">
            <label>Maks. legów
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
          <p className="darts-muted">Best of {rules.legCount} · do {legsToWin(rules.legCount)} {rules.legCount === 1 ? 'wygranego lega' : 'wygranych legów'}</p>
        </>}
        {mode === 'x01' && <>
          <label className="darts-check">
            <input type="checkbox" checked={rules.doubleIn} onChange={(event) => setRules({ ...rules, doubleIn: event.target.checked })} />
            <span>Start od podwójnej <small>Double-in</small></span>
          </label>
          <label className="darts-check">
            <input type="checkbox" checked={rules.doubleOut} onChange={(event) => setRules({ ...rules, doubleOut: event.target.checked })} />
            <span>Zejście podwójną <small>Double-out</small></span>
          </label>
        </>}
      </section>

      <section className="panel darts-panel" aria-labelledby="darts-players-heading">
        <div className="darts-board-head darts-lobby-actions">
          <h2 id="darts-players-heading">{solo ? 'Wybierz gracza' : 'Gracze'}</h2>
          {!solo && <button type="button" className="darts-button" onClick={() => setSelected(shufflePlayers(selected))}
            disabled={selected.length < 2 || addingGuest || saving}>Wymieszaj kolejność</button>}
        </div>
        <div className="darts-player-options">
          {players.map((player) => (
            <label className="darts-check" key={player.id}>
              <input type={solo ? 'radio' : 'checkbox'} name="darts-players" checked={playerIds.includes(player.id)} onChange={(event) => {
                if (solo) {
                  setRunnerId(player.id);
                  return;
                }
                const checked = event.target.checked;
                setSelected((current) => checked ? [...current, player.id] : current.filter((id) => id !== player.id));
              }} />
              <span>{player.name}{player.id.startsWith('guest:') && <small>Gość</small>}</span>
            </label>
          ))}
        </div>
        {!solo && <p className="darts-muted darts-order" role="status">{selectedPlayers.length
          ? `Kolejność rzutów · ${selectedPlayers.map((player) => player.name).join(' → ')}` : 'Wybierz graczy do meczu.'}</p>}
        <label className="darts-guest-label" htmlFor="darts-guest">Gracz tylko do Darta</label>
        <div className="darts-guest">
          <input id="darts-guest" value={guestName} maxLength={40} placeholder="Imię lub pseudonim"
            onChange={(event) => { setGuestName(event.target.value); setGuestError(''); }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); void addGuest(); }
            }} />
          <button type="button" className="darts-button" onClick={() => void addGuest()} disabled={!guestName.trim() || addingGuest || saving}>Dodaj gracza</button>
        </div>
        {guestError && <p className="darts-error" role="alert">{guestError}</p>}
      </section>

      <div className="darts-setup-actions">
        <button className="darts-button" type="button" onClick={onBack} disabled={saving || addingGuest}>Wróć</button>
        <button className="darts-button darts-primary" type="submit" disabled={!selectedPlayers.length || saving || addingGuest}>Rozpocznij grę</button>
      </div>
    </form>
  );
}
