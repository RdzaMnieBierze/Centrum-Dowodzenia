import { useState } from 'react';
import { DartsKeypad } from './DartsKeypad';
import { BingoCard, DartsClock } from './DartsTargets';
import { average, COLOR_NAMES, dartLabel, formatTime, gameLabel, legsToWin, replayGame, scoreVisit, suggestCheckout, type Dart, type DartsGame } from './game';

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
  const mode = rules.mode ?? 'x01';
  const race = mode === 'clock';
  const solo = race && game.players.length === 1 && rules.legCount === 1;
  const preview = next && scoreVisit(rules, next, draft);

  function saveVisit(darts: Dart[], timeMs?: number) {
    if (disabled || !next || !preview || (!race && darts.length < 3 && preview.outcome === 'scored')) return;
    const updatedTurns = [...currentTurns, { playerId: next.player.id, darts, timeMs }];
    onSave({ ...game, legs: [...legs.slice(0, -1), updatedTurns], draft: [] });
    setCorrectionError('');
  }

  function removeVisit(index: number) {
    if (disabled || draft.length || visibleLeg !== leg) return;
    const updatedTurns = currentTurns.filter((_, turnIndex) => turnIndex !== index);
    const updatedGame = { ...game, legs: [...legs.slice(0, -1), updatedTurns] };
    const draws = game.draws;
    const draw = draws?.[legs.length - 1];
    if (draws && draw) {
      updatedGame.draws = [...draws.slice(0, -1), {
        ...draw,
        singlesOnlyVisits: draw.singlesOnlyVisits && index < draw.singlesOnlyVisits
          ? draw.singlesOnlyVisits - 1 : draw.singlesOnlyVisits,
        overshootCheckoutVisits: draw.overshootCheckoutVisits && index < draw.overshootCheckoutVisits
          ? draw.overshootCheckoutVisits - 1 : draw.overshootCheckoutVisits,
      }];
    }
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
            <p className="eyebrow">{gameLabel(rules)}{mode === 'x01' && rules.doubleIn && ' · Double-in'}{mode === 'x01' && rules.doubleOut && ' · Double-out'}</p>
            {solo ? <h2 id="darts-score-heading">Próba solo</h2> : <>
              <h2 id="darts-score-heading">Leg {legs.length} z {rules.legCount}</h2>
              <p className="darts-muted">Do wygrania meczu · {legsToWin(rules.legCount)} {rules.legCount === 1 ? 'leg' : 'legi'}</p>
            </>}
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
                  {!solo && place > 0 && <span>Miejsce {place}</span>}
                  {active && <span>Rzuca</span>}
                </div>
                {mode === 'x01' && <p className="darts-remaining"><strong>{score.remaining}</strong><span>pkt do zejścia</span></p>}
                {score.color && <span className="darts-color-tag" data-color={score.color}>{COLOR_NAMES[score.color]}</span>}
                {score.card && <p className="darts-remaining"><strong>{score.marks?.length ?? 0}</strong><span>z 25 pól</span></p>}
                {race && <strong className="darts-time">{score.elapsed === undefined ? `${score.points}/20` : formatTime(score.elapsed)}</strong>}
                {next && !score.opened && <p className="darts-waiting">Czeka na podwójną</p>}
                <dl className="darts-score-metrics">
                  {mode === 'x01' && <>
                    <div><dt>Śr. lega</dt><dd>{displayAverage(score.points, score.dartsThrown)}</dd></div>
                    <div><dt>Śr. meczu</dt><dd>{displayAverage(total.points, total.dartsThrown)}</dd></div>
                  </>}
                  {score.color && <><div><dt>Punkty</dt><dd>{score.points}</dd></div><div><dt>Do celu</dt><dd>{score.remaining}</dd></div></>}
                  {(score.card || race) && <div><dt>Lotki</dt><dd>{score.dartsThrown}</dd></div>}
                  {!solo && <div><dt>Wygrane legi</dt><dd>{total.wins}</dd></div>}
                </dl>
                {score.card && !active && <details className="darts-card-details" open={!next && place === 1}>
                  <summary>Plansza · {score.player.name}</summary>
                  <BingoCard card={score.card} marks={score.marks ?? []} />
                </details>}
              </article>
            );
          })}
        </div>
        {mode === 'x01' && <p className="darts-muted darts-average-note">Punkty do zejścia · średnie na 3 lotki</p>}
      </section>

      <div className="darts-game-grid">
        <section className="panel darts-panel" aria-labelledby="darts-turn-heading">
          {next && preview ? (
            <>
              <h2 id="darts-turn-heading">{solo ? 'Próba' : 'Kolejka'} · {next.player.name}</h2>
              {race ? (
                <DartsClock startedAt={next.startedAt} target={21 - next.remaining} disabled={disabled}
                  onThrow={(field) => saveVisit(field === undefined ? [] : [{ field, multiplier: 1 }], Date.now())} />
              ) : (
                <>
                  {next.card && <BingoCard card={next.card} marks={preview.marks ?? []} />}
                  <DartsKeypad key={`${legs.length}:${leg.visits.length}`} draft={draft} points={preview.points}
                    color={next.color} bingo={!!next.card}
                    remaining={preview.remaining} outcome={preview.outcome}
                    checkout={suggestCheckout(rules, preview, 3 - draft.length)}
                    disabled={disabled} onDraftChange={onDraftChange} onSave={() => saveVisit(draft)} />
                </>
              )}
            </>
          ) : (
            <div className="darts-result" role="status">
              {solo && leg.scores[0].elapsed !== undefined ? <>
                <h2 id="darts-turn-heading">Koniec próby</h2>
                <p>Twój czas · {formatTime(leg.scores[0].elapsed)}</p>
              </> : <>
                <h2 id="darts-turn-heading">{finished ? 'Koniec meczu' : 'Leg zakończony'}</h2>
                <p>{finished
                  ? (winners.length > 1 ? `Remis · ${winners.join(', ')}` : `Wygrywa ${winners[0]}`)
                  : `Leg wygrywa ${leg.finishOrder[0].name}.`}</p>
              </>}
              <button className="darts-button darts-primary" type="button" onClick={finished ? onSetup : nextLeg} disabled={disabled}>
                {finished ? 'Zagraj ponownie' : 'Rozpocznij kolejny leg'}
              </button>
            </div>
          )}
        </section>

        <section className="panel darts-panel" aria-labelledby="darts-history-heading">
          <div className="darts-board-head">
            <h2 id="darts-history-heading">{solo ? 'Historia próby' : 'Kolejki w legu'}</h2>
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
                      <span>{visit.darts.length ? visit.darts.map(dartLabel).join(' · ') : 'Start stopera'}</span>
                    </div>
                    <div className="darts-history-result">
                      <strong>{visit.elapsed !== undefined ? formatTime(visit.elapsed)
                        : `${visit.points} ${mode === 'bingo' ? 'pól' : 'pkt'}`}</strong>
                      {visit.outcome !== 'scored' && <span>{visit.outcome === 'bust' ? 'Bust' : 'Zamknięcie'}</span>}
                    </div>
                    {visibleLeg === leg && (!race || index === currentTurns.length - 1) && <button className="darts-button darts-remove" type="button" disabled={disabled || draft.length > 0}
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
