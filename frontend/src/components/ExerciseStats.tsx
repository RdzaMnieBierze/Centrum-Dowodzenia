import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../api';
import type { EntityId, Exercise, ExerciseStats as ExerciseStatsData, TrackingType } from '../types';
import { formatDate, formatDuration } from '../utils';

type Props = {
  exercises: Exercise[];
  onNotice: (message: string, error?: boolean) => void;
};

function formatNumber(value: number) {
  return new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 2 }).format(value);
}

function formatMetric(value: number | null, trackingType: TrackingType) {
  if (value === null) return '—';
  if (trackingType === 'duration') return formatDuration(value);
  if (trackingType === 'distance_duration') return `${formatNumber(value)} km`;
  if (trackingType === 'weighted_reps') return `${formatNumber(value)} kg`;
  return `${formatNumber(value)} powt.`;
}

function formatEntry(entry: ExerciseStatsData['entries'][number], trackingType: TrackingType) {
  if (trackingType === 'duration') return formatDuration(entry.duration_seconds);
  if (trackingType === 'distance_duration') return `${formatNumber(entry.distance_km ?? 0)} km · ${formatDuration(entry.duration_seconds)}`;
  if (trackingType === 'weighted_reps') return `${formatNumber(entry.weight_kg ?? 0)} kg × ${entry.repetitions ?? 0}`;
  return `${entry.repetitions ?? 0} powt.`;
}

function summaryItems(stats: ExerciseStatsData) {
  const { summary } = stats;
  const items = [
    { label: 'Aktywne dni', value: String(summary.active_days) },
    { label: 'Serie', value: String(summary.total_sets) },
  ];
  if (stats.tracking_type === 'reps') {
    items.push({ label: 'Łącznie powtórzeń', value: String(summary.total_repetitions) });
    items.push({ label: 'Najlepszy wynik', value: formatMetric(summary.best_repetitions, stats.tracking_type) });
  } else if (stats.tracking_type === 'weighted_reps') {
    items.push({ label: 'Najcięższa seria', value: formatMetric(summary.best_weight_kg, stats.tracking_type) });
    items.push({ label: 'Objętość', value: summary.total_volume_kg === null ? '—' : `${formatNumber(summary.total_volume_kg)} kg` });
  } else if (stats.tracking_type === 'distance_duration') {
    items.push({ label: 'Dystans', value: summary.total_distance_km === null ? '—' : `${formatNumber(summary.total_distance_km)} km` });
    items.push({ label: 'Czas', value: formatDuration(summary.total_duration_seconds) });
  } else {
    items.push({ label: 'Łączny czas', value: formatDuration(summary.total_duration_seconds) });
    items.push({ label: 'Najdłuższa seria', value: formatMetric(summary.best_duration_seconds, stats.tracking_type) });
  }
  return items;
}

export function ExerciseStats({ exercises, onNotice }: Props) {
  const [selectedId, setSelectedId] = useState<EntityId | ''>(exercises[0]?.id ?? '');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [stats, setStats] = useState<ExerciseStatsData | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setSelectedId((current) => exercises.some((exercise) => String(exercise.id) === String(current)) ? current : exercises[0]?.id ?? '');
  }, [exercises]);

  async function loadStats() {
    if (selectedId === '') return;
    setLoading(true);
    try {
      setStats(await api.exerciseStats(selectedId, fromDate, toDate));
    } catch (error) {
      onNotice(error instanceof Error ? error.message : 'Nie udało się wczytać statystyk', true);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (selectedId === '' || !exercises.some((exercise) => String(exercise.id) === String(selectedId))) return;
    void loadStats();
  }, [selectedId, exercises]);

  function submit(event: FormEvent) {
    event.preventDefault();
    void loadStats();
  }

  if (!exercises.length) {
    return (
      <details className="panel stats-panel collapsible-panel">
        <summary className="stats-heading collapsible-summary">
          <div><p className="eyebrow">Historia i progres</p><h2>Statystyki ćwiczeń</h2></div>
          <span className="stats-caption">brak danych</span>
        </summary>
        <div className="empty">Brak ćwiczeń do pokazania statystyk.</div>
      </details>
    );
  }

  const visiblePoints = stats?.points.slice(-20) ?? [];
  const maxPoint = Math.max(...visiblePoints.map((point) => point.value), 1);

  return (
    <details className="panel stats-panel collapsible-panel">
      <summary className="stats-heading collapsible-summary">
        <div><p className="eyebrow">Historia i progres</p><h2>Statystyki ćwiczeń</h2></div>
        <span className="stats-caption">{stats?.metric_label ?? 'Wybierz ćwiczenie'}</span>
      </summary>
      <form className="stats-filters" onSubmit={submit}>
        <label><span>Ćwiczenie</span><select value={String(selectedId)} onChange={(event) => setSelectedId(exercises.find((exercise) => String(exercise.id) === event.target.value)?.id ?? '')}>{exercises.map((exercise) => <option value={String(exercise.id)} key={String(exercise.id)}>{exercise.name}</option>)}</select></label>
        <label><span>Od</span><input type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} /></label>
        <label><span>Do</span><input type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} /></label>
        <button className="stats-filter-button" type="submit" disabled={loading}>{loading ? 'Ładowanie…' : 'Pokaż statystyki'}</button>
      </form>

      {!stats ? <div className="empty">Wybierz ćwiczenie, aby zobaczyć historię.</div> : <>
        <div className="stats-summary">{summaryItems(stats).map((item) => <div className="stats-summary-card" key={item.label}><small>{item.label}</small><strong>{item.value}</strong></div>)}</div>
        {visiblePoints.length ? <div className="stats-chart-card">
          <div className="stats-chart-title"><strong>{stats.metric_label}</strong><small>{stats.points.length > 20 ? 'Ostatnie 20 punktów' : 'Wszystkie zapisane punkty'}</small></div>
          <div className="stats-chart" role="img" aria-label={`Wykres: ${stats.metric_label}`}>
            {visiblePoints.map((point) => <div className="stats-chart-column" key={point.date}><div className="stats-bar-track"><div className="stats-bar" style={{ height: `${Math.max((point.value / maxPoint) * 100, 4)}%` }} title={`${point.date}: ${formatMetric(point.value, stats.tracking_type)}`} /></div><small>{point.date.slice(5)}</small></div>)}
          </div>
        </div> : <div className="empty stats-no-history">Brak historii dla tego ćwiczenia w wybranym zakresie.</div>}
        <div className="stats-history">
          <div className="stats-history-heading"><h3>Wartości źródłowe</h3><span>{stats.entries.length} {stats.entries.length === 1 ? 'seria' : 'serii'}</span></div>
          {stats.entries.length ? <div className="stats-history-list">{stats.entries.slice().reverse().map((entry) => <div className="stats-history-row" key={`${entry.date}-${entry.set_number}`}><span>{formatDate(entry.date)}</span><strong>Seria {entry.set_number}</strong><span>{formatEntry(entry, stats.tracking_type)}</span></div>)}</div> : <div className="empty">Brak zapisanych serii.</div>}
        </div>
      </>}
    </details>
  );
}
