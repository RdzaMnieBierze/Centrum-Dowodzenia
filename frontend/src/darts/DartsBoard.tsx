import { useState } from 'react';
import { DartsKeypad } from './DartsKeypad';
import { average, dartLabel, legsToWin, replayGame, scoreVisit, suggestCheckout, type Dart, type DartsGame } from './game';

type Props = {
  game: DartsGame;
  progress: NonNullable<ReturnType<typeof replayGame>>;
  disabled: boolean;
  onSave: (game: DartsGame) => void;
  onDraftChange: (draft: Dart[]) => void;
  onSetup: () => void;
};

const averageFormat = new Intl.NumberFormat('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function displayAverage(points: number, darts: number) {
  const value = average(points, darts);
  return value === null ? '—' : averageFormat.format(value);
}

export function DartsBoard({ game, progress, disabled, onSave, onDraftChange, onSetup }: Props) {
  const [correctionError, setCorrectionError] = useState('');
  const [historyIndex, setHistoryIndex] = useState<number | null>(null);
  const { leg, totals, finished } = progress;
  const { rules, draft, legs } = game;
  const currentTurns = legs[legs.length - 1];
  const visibleLeg = progress.legs[historyIndex ?? legs.length - 1] ?? leg;
  const next = leg.next;
  const preview = next && scoreVisit(rules, next, draft);

  function saveVisit() {
    if (disabled || !next || !preview || (draft.length < 3 && preview.outcome === 'scored')) return;
    const updatedTurns = [...currentTurns, { playerId: next.player.id, darts: draft }];
    onSave({ ...game, legs: [...legs.slice(0, -1), updatedTurns], draft: [] });
    setCorrectionError('');
  }

  function removeVisit(index: number) {
    if (disabled || draft.length || visibleLeg !== leg) return;
    const updatedTurns = currentTurns.filter((_, turnIndex) => turnIndex !== index);
    const updatedGame = { ...game, legs: [...legs.slice(0, -1), updatedTurns] };
    if (!replayGame(updatedGame)) {
      setCorrectionError('Ta korekta zmienia późniejsze kolejki. Zacznij usuwanie od najnowszego wpisu.');
      return;
    }
    if (!window.confirm(`Usunąć kolejkę gracza ${leg.visits[index].player.name}?`)) return;
    onSave(updatedGame);
    setCorrectionError('');
  }

  function nextLeg() {
    if (disabled || next || finished) return;
    onSave({ ...game, legs: [...legs, []], draft: [] });
    setHistoryIndex(null);
    setCorrectionError('');
  }

  const mostWins = Math.max(...totals.map((total) => total.wins));
  const winners = totals.filter((total) => total.wins === mostWins).map(({ player }) => player.name);

  return (
    <>
      <section className="panel darts-panel" aria-labelledby="darts-score-heading">
        <div className="darts-board-head">
          <div>
            <p className="eyebrow">X01 · {rules.startScore}{rules.doubleIn && ' · Double-in'}{rules.doubleOut && ' · Double-out'}</p>
            <h2 id="darts-score-heading">Leg {legs.length} z {rules.legCount}</h2>
            <p className="darts-muted">Do wygrania meczu · {legsToWin(rules.legCount)} {rules.legCount === 1 ? 'leg' : 'legi'}</p>
          </div>
          <button type="button" className="darts-button" onClick={onSetup} disabled={disabled}>Nowa gra</button>
        </div>
        <div className="darts-score-grid">
          {leg.scores.map((score, index) => {
            const place = leg.finishOrder.findIndex((player) => player.id === score.player.id) + 1;
            const active = score.player.id === next?.player.id;
            const total = totals[index];
            return (
              <article className={`darts-score-card${active ? ' darts-score-active' : ''}`} key={score.player.id}>
                <div className="darts-score-name">
                  <h3>{score.player.name}</h3>
                  {place > 0 && <span>Miejsce {place}</span>}
                  {active && <span>Rzuca</span>}
                </div>
                <p className="darts-remaining" aria-label={`${score.remaining} punktów do zejścia`}><strong>{score.remaining}</strong><span>pkt do zejścia</span></p>
                {next && !score.opened && <p className="darts-waiting">Czeka na podwójną</p>}
                <dl className="darts-score-metrics">
                  <div><dt>Śr. lega</dt><dd>{displayAverage(score.points, score.dartsThrown)}</dd></div>
                  <div><dt>Śr. meczu</dt><dd>{displayAverage(total.points, total.dartsThrown)}</dd></div>
                  <div><dt>Wygrane legi</dt><dd>{total.wins}</dd></div>
                </dl>
              </article>
            );
          })}
        </div>
        <p className="darts-muted darts-average-note">Punkty do zejścia · średnie na 3 lotki</p>
      </section>

      <div className="darts-game-grid">
        <section className="panel darts-panel" aria-labelledby="darts-turn-heading">
          {next && preview ? (
            <>
              <h2 id="darts-turn-heading">Kolejka · {next.player.name}</h2>
              <DartsKeypad key={`${legs.length}:${leg.visits.length}`} draft={draft} points={preview.points}
                remaining={preview.remaining} outcome={preview.outcome} checkout={suggestCheckout(rules, preview, 3 - draft.length)}
                disabled={disabled} onDraftChange={onDraftChange} onSave={saveVisit} />
            </>
          ) : (
            <div className="darts-result" role="status">
              <h2 id="darts-turn-heading">{finished ? 'Koniec meczu' : 'Leg zakończony'}</h2>
              <p>{finished
                ? (winners.length > 1 ? `Remis · ${winners.join(', ')}` : `Wygrywa ${winners[0]}`)
                : `Leg wygrywa ${leg.finishOrder[0].name}.`}</p>
              <button className="darts-button darts-primary" type="button" onClick={finished ? onSetup : nextLeg} disabled={disabled}>
                {finished ? 'Zagraj ponownie' : 'Rozpocznij kolejny leg'}
              </button>
            </div>
          )}
        </section>

        <section className="panel darts-panel" aria-labelledby="darts-history-heading">
          <div className="darts-board-head">
            <h2 id="darts-history-heading">Kolejki w legu</h2>
            {legs.length > 1 && <select className="darts-leg-select" aria-label="Leg w historii"
              value={historyIndex ?? legs.length - 1} onChange={(event) => {
                const index = Number(event.target.value);
                setHistoryIndex(index === legs.length - 1 ? null : index);
              }}>
              {legs.map((_, index) => <option key={index} value={index}>Leg {index + 1}</option>)}
            </select>}
          </div>
          {correctionError && <p className="darts-error" role="alert">{correctionError}</p>}
          {!visibleLeg.visits.length ? <p className="darts-muted">Pierwsza kolejka pojawi się po zapisaniu lotek.</p> : (
            <ol className="darts-history" reversed>
              {[...visibleLeg.visits].reverse().map((visit, row) => {
                const index = visibleLeg.visits.length - row - 1;
                return (
                  <li key={index}>
                    <div className="darts-history-copy">
                      <strong>{visit.player.name}</strong>
                      <span>{visit.darts.map(dartLabel).join(' · ')}</span>
                    </div>
                    <div className="darts-history-result">
                      <strong>{visit.points} pkt</strong>
                      {visit.outcome !== 'scored' && <span>{visit.outcome === 'bust' ? 'Bust' : 'Zamknięcie'}</span>}
                    </div>
                    {visibleLeg === leg && <button className="darts-button darts-remove" type="button" disabled={disabled || draft.length > 0}
                      aria-label={`Usuń kolejkę ${index + 1} gracza ${visit.player.name}`}
                      onClick={() => removeVisit(index)}>Usuń</button>}
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      </div>
    </>
  );
}
