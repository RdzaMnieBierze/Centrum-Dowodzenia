import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { formatTime, MODES } from './game';
import type { DartsStatistics } from './types';
import { DartsAverageChart } from './DartsAverageChart';
import { DartsBoardHeatmap } from './DartsBoardHeatmap';

type MatchResult = DartsStatistics['matches'][number];
type GameMode = 'x01' | NonNullable<MatchResult['mode']>;

function completedLegDarts(matches: DartsStatistics['matches'], mode: GameMode, startScore?: MatchResult['start_score']) {
  return matches
    .filter((match) => (match.mode ?? 'x01') === mode && (mode !== 'x01' || match.start_score === startScore))
    .flatMap((match) => match.legs
      .filter((leg) => leg.finished && !(mode === 'clock' && leg.darts_thrown === 20))
      .map((leg) => leg.darts_thrown));
}

function throwCountSummary(values: number[]) {
  return {
    minimum: values.length ? Math.min(...values) : null,
    average: values.length ? values.reduce((total, value) => total + value, 0) / values.length : null,
  };
}
type FieldStatistic = DartsStatistics['fields'][number];
type FieldSortKey = keyof FieldStatistic;
type SortDirection = 'asc' | 'desc';

const fieldColumns: Array<{ key: FieldSortKey; label: string }> = [
  { key: 'field', label: 'Pole' },
  { key: 'single', label: '×1' },
  { key: 'double', label: '×2' },
  { key: 'triple', label: '×3' },
  { key: 'hits', label: 'Razem' },
  { key: 'percent_of_darts', label: 'Udział' },
];

function compareFields(a: FieldStatistic, b: FieldStatistic, key: FieldSortKey) {
  const left = a[key];
  const right = b[key];
  if (left === null) return right === null ? 0 : 1;
  if (right === null) return -1;
  return left - right;
}

function legResult(mode: MatchResult['mode'], leg: MatchResult['legs'][number]) {
  if (mode === 'clock') return leg.time_ms == null ? 'W trakcie' : formatTime(leg.time_ms);
  if (mode === 'bingo') return `Pola · ${leg.points}`;
  if (mode === 'colors') return `${leg.points} pkt`;
  return number(leg.average);
}

const decimals = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 2 });
const dateFormat = new Intl.DateTimeFormat('pl-PL', { dateStyle: 'medium' });

function number(value: number | null) {
  return value === null ? '—' : decimals.format(value);
}

function recordLink(record: { match_id: string; leg: number } | null, onOpenMatch: (id: string) => void) {
  return record && <button className="darts-record-link" type="button" onClick={() => onOpenMatch(record.match_id)}>Mecz · leg {record.leg}</button>;
}

export function DartsStatsView({ onOpenMatch }: { onOpenMatch: (id: string) => void }) {
  const [stats, setStats] = useState<DartsStatistics | null>(null);
  const [error, setError] = useState('');
  const [fieldSort, setFieldSort] = useState<{ key: FieldSortKey; direction: SortDirection }>({ key: 'field', direction: 'asc' });
  const load = useCallback(async () => {
    setError('');
    try { setStats(await api.dartsStatistics()); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Nie udało się wczytać statystyk'); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  if (error) return <section className="panel darts-panel">
    <p className="darts-error" role="alert">{error}</p>
    <button className="darts-button" type="button" onClick={() => void load()}>Spróbuj ponownie</button>
  </section>;
  if (!stats) return <p className="darts-muted" role="status">Wczytywanie statystyk…</p>;
  const { summary, by_format, fields, multipliers, matches } = stats;
  const best = summary.best_leg;
  const sortedFields = [...fields].sort((a, b) => {
    const result = compareFields(a, b, fieldSort.key);
    return fieldSort.direction === 'asc' ? result : -result;
  });
  const clockTimes = matches.filter((match) => match.mode === 'clock')
    .flatMap((match) => match.legs.map((leg) => leg.time_ms).filter((time): time is number => time != null));
  const bestClockTime = clockTimes.length ? Math.min(...clockTimes) : null;


  return (
    <>
      <section className="panel darts-panel">
        <h2>Moje statystyki</h2>
        {!summary.darts_thrown && <p className="darts-muted">Statystyki pojawią się po zapisaniu pierwszej kolejki.</p>}
        <dl className="darts-stats-grid">
          <div><dt>Średnia X01 na 3 lotki</dt><dd>{number(summary.average)}</dd></div>
          <div><dt>Lotki · pudła</dt><dd>{summary.darts_thrown} · {summary.misses}</dd></div>
          <div><dt>Wygrane mecze</dt><dd>{summary.match_wins} / {summary.matches_finished}</dd></div>
          <div><dt>Wygrane legi</dt><dd>{summary.leg_wins} / {summary.legs_finished}</dd></div>
          <div><dt>Najlepszy ukończony leg</dt><dd>{number(best?.average ?? null)}</dd>
            {best?.finished_at && <small>{dateFormat.format(new Date(best.finished_at))}</small>}{recordLink(best, onOpenMatch)}</div>
          <div><dt>Najlepsza kolejka z 3 lotek</dt><dd>{number(summary.best_visit?.points ?? null)}</dd>{recordLink(summary.best_visit, onOpenMatch)}</div>
          <div><dt>Najwyższe zejście</dt><dd>{number(summary.highest_checkout?.points ?? null)}</dd>{recordLink(summary.highest_checkout, onOpenMatch)}</div>
          <div><dt>Kolejki 60+ · 100+ · 140+ · 180</dt><dd>{summary.visits_60} · {summary.visits_100} · {summary.visits_140} · {summary.visits_180}</dd></div>
        </dl>
        <div className="darts-stats-table-scroll">
          <table className="darts-stats-table darts-format-table">
            <caption>Wyniki według formatu</caption>
            <thead><tr>
              <th scope="col">Format</th><th scope="col">Mecze</th><th scope="col">Wygrane</th><th scope="col">Śr. na 3</th>
              <th scope="col">Najlepszy czas</th><th scope="col">Min. lotek do końca</th><th scope="col">Śr. lotek do końca</th>
            </tr></thead>
            <tbody>{by_format.map((mode) => {
              const throws = throwCountSummary(completedLegDarts(matches, 'x01', mode.start_score));
              return <tr key={mode.start_score}>
                <th scope="row">{mode.start_score}</th><td>{mode.matches}</td><td>{mode.match_wins}</td><td>{number(mode.average)}</td>
                <td>—</td><td>{throws.minimum ?? '—'}</td><td>{number(throws.average)}</td>
              </tr>;
            })}
            {stats.other_modes?.map((row) => {
              const throws = throwCountSummary(completedLegDarts(matches, row.mode));
              return <tr key={row.mode}>
                <th scope="row">{MODES[row.mode]}</th>
                <td>{row.matches}</td><td>{row.mode === 'clock' ? '—' : row.match_wins}</td><td>—</td>
                <td>{row.mode === 'clock' && bestClockTime !== null ? formatTime(bestClockTime) : '—'}</td>
                <td>{throws.minimum ?? '—'}</td><td>{number(throws.average)}</td>
              </tr>;
            })}</tbody>
          </table>
        </div>
        <p className="darts-muted">Lotki liczę tylko w ukończonych legach. W „Najszybszym kółku” pomijam wyniki z 20 lotkami, bo w starszych zapisach nie rejestrowano pudeł.</p>
      </section>

      <DartsAverageChart matches={matches} />

      <section className="panel darts-panel">
        <h2>Trafienia</h2>
        <p className="darts-muted">Mnożniki pokazują udział w trafieniach. Rozkład pól liczy procent od wszystkich lotek, razem z pudłami.</p>
        <dl className="darts-stats-grid darts-multiplier-stats">
          {multipliers.map((item) => <div key={item.multiplier}>
            <dt>×{item.multiplier}</dt><dd>{item.hits}</dd><small>{item.percent_of_hits === null ? '—' : `${number(item.percent_of_hits)}%`}</small>
          </div>)}
        </dl>
        <DartsBoardHeatmap fields={fields} dartsThrown={summary.darts_thrown} />
        <details className="darts-stats-details">
          <summary>Rozkład pól 1–20 i 25</summary>
          <div className="darts-stats-table-scroll">
            <table className="darts-stats-table darts-fields-table">
              <thead><tr>{fieldColumns.map((column) => <th key={column.key} scope="col"
                aria-sort={fieldSort.key === column.key ? (fieldSort.direction === 'asc' ? 'ascending' : 'descending') : 'none'}>
                <button className="darts-sort-button" type="button" aria-label={'Sortuj według: ' + column.label}
                  onClick={() => setFieldSort((current) => current.key === column.key
                    ? { key: column.key, direction: current.direction === 'asc' ? 'desc' : 'asc' }
                    : { key: column.key, direction: column.key === 'field' ? 'asc' : 'desc' })}>
                  {column.label}<span className="darts-sort-indicator" aria-hidden="true">
                    {fieldSort.key === column.key ? (fieldSort.direction === 'asc' ? '↑' : '↓') : '↕'}
                  </span>
                </button>
              </th>)}</tr></thead>
              <tbody>{sortedFields.map((field) => <tr key={field.field}>
                <th scope="row">{field.field}</th><td>{field.single}</td><td>{field.double}</td><td>{field.field === 25 ? '—' : field.triple}</td>
                <td>{field.hits}</td>
                <td>{field.percent_of_darts === null ? '—' : number(field.percent_of_darts) + '%'}</td>
              </tr>)}</tbody>
            </table>
          </div>
        </details>
      </section>

      {matches.length > 0 && <section className="panel darts-panel">
        <h2>Wyniki meczów i legów</h2>
        <div className="darts-stats-match-list">
          {matches.map((match) => <details className="darts-stats-details" key={match.id}>
            <summary>{match.mode && match.mode !== 'x01' ? MODES[match.mode] : match.start_score} · {dateFormat.format(new Date(match.updated_at))}
              {(!match.mode || match.mode === 'x01') && ` · ${number(match.average)}`}</summary>
            <ul>{match.legs.map((leg) => <li key={leg.leg}>
              {match.mode === 'clock' ? 'Próba' : 'Leg'} {leg.leg} · {legResult(match.mode, leg)} · Lotki · {leg.darts_thrown}
            </li>)}</ul>
            <button type="button" className="darts-record-link" onClick={() => onOpenMatch(match.id)}>Pokaż mecz</button>
          </details>)}
        </div>
      </section>}
    </>
  );
}
