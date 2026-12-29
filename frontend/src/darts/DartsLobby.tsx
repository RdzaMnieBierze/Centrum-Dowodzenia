import { gameLabel } from './game';
import type { DartsMatchSummary } from './types';

const dateFormat = new Intl.DateTimeFormat('pl-PL', { dateStyle: 'medium', timeStyle: 'short' });

type Props = {
  matches: DartsMatchSummary[];
  busy: boolean;
  canStart: boolean;
  canImport: boolean;
  onStart: () => void;
  onImport: () => void;
  onOpen: (id: string) => void;
  onDelete: (match: DartsMatchSummary) => void;
  onRefresh: () => void;
  onStatistics: () => void;
  onTraining: () => void;
};

export function DartsLobby({ matches, busy, canStart, canImport, onStart, onImport, onOpen, onDelete, onRefresh, onStatistics, onTraining }: Props) {
  const sections = [
    { title: 'W trakcie', matches: matches.filter((match) => !match.finished_at) },
    { title: 'Zakończone mecze', matches: matches.filter((match) => match.finished_at) },
  ];
  return (
    <>
      <section className="panel darts-panel">
        <div className="darts-board-head darts-lobby-actions">
          <h2>Mecze</h2>
          <div className="darts-action-group">
            <button type="button" className="darts-button" onClick={onRefresh} disabled={busy}>Odśwież</button>
            <button type="button" className="darts-button" onClick={onStatistics} disabled={busy}>Moje statystyki</button>
            <button type="button" className="darts-button" onClick={onTraining} disabled={busy}>Trening</button>
            <button type="button" className="darts-button darts-primary" onClick={onStart} disabled={busy || !canStart}>Nowy mecz</button>
          </div>
        </div>
        {canImport && <div className="darts-lobby-actions darts-board-head">
          <p className="darts-muted">W tej przeglądarce jest wcześniejsza gra.</p>
          <button type="button" className="darts-button" onClick={onImport} disabled={busy || !canStart}>Przenieś do Centrum</button>
        </div>}
        {sections.map((section) => (
          <section className="darts-match-section" key={section.title}>
            <h3>{section.title}</h3>
            {section.matches.length ? (
              <ul className="darts-match-list">
                {section.matches.map((match) => {
                  const solo = match.rules.mode === 'clock' && match.players.length === 1 && match.rules.legCount === 1;
                  const winners = match.players.filter((player) => match.winner_ids.includes(player.id)).map(({ name }) => name).join(', ');
                  const names = match.players.map(({ name }) => name).join(' · ');
                  const date = dateFormat.format(new Date(match.updated_at));
                  return <li key={match.id}>
                    <button className="darts-button darts-match-link" type="button" disabled={busy} onClick={() => onOpen(match.id)}>
                      <span>
                        <strong>{names}</strong>
                        <small>{date}</small>
                      </span>
                      <span>
                        <strong>{gameLabel(match.rules)}</strong>
                        <small>{solo ? (match.finished_at ? 'Próba ukończona' : 'Próba w toku') : match.finished_at
                          ? (match.winner_ids.length > 1 ? `Remis · ${winners}` : winners)
                          : `Leg ${match.current_leg} z ${match.rules.legCount}`}</small>
                      </span>
                    </button>
                    <button className="darts-button darts-remove" type="button" disabled={busy}
                      aria-label={`Usuń mecz ${names}, ${date}`} onClick={() => onDelete(match)}>Usuń</button>
                  </li>;
                })}
              </ul>
            ) : <p className="darts-muted">Brak meczów.</p>}
          </section>
        ))}
      </section>
    </>
  );
}
