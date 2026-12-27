import type { DartsStatistics } from './types';

type Match = DartsStatistics['matches'][number];
type SeriesKey = 'max' | 'min' | 'mean';
type DayValues = { date: string; max: number; min: number; mean: number; legs: number };

const valueFormat = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 1 });
const dateFormat = new Intl.DateTimeFormat('pl-PL', { day: 'numeric', month: 'short' });
const fullDateFormat = new Intl.DateTimeFormat('pl-PL', { dateStyle: 'long' });

const series: Array<{ key: SeriesKey; label: string; color: string; marker: 'circle' | 'diamond' | 'square' }> = [
  { key: 'max', label: 'Maksymalna średnia lega', color: '#e56b58', marker: 'circle' },
  { key: 'min', label: 'Minimalna średnia lega', color: '#78c590', marker: 'diamond' },
  { key: 'mean', label: 'Średnia ze średnich legów', color: '#e0bb70', marker: 'square' },
];

function localDateKey(value: string) {
  const date = new Date(value);
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}

function getDailyValues(matches: Match[]): DayValues[] {
  const byDay = new Map<string, number[]>();

  for (const match of matches) {
    if (match.mode && match.mode !== 'x01') continue;
    for (const leg of match.legs) {
      if (!leg.completed || !leg.finished_at || leg.average === null || !Number.isFinite(leg.average)) continue;
      const key = localDateKey(leg.finished_at);
      const values = byDay.get(key) ?? [];
      values.push(leg.average);
      byDay.set(key, values);
    }
  }

  return Array.from(byDay, ([date, values]) => ({
    date,
    max: Math.max(...values),
    min: Math.min(...values),
    mean: values.reduce((total, value) => total + value, 0) / values.length,
    legs: values.length,
  })).sort((a, b) => a.date.localeCompare(b.date));
}

function pointX(index: number, count: number, left: number, right: number) {
  return count < 2 ? (left + right) / 2 : left + (index / (count - 1)) * (right - left);
}

function markerShape(marker: 'circle' | 'diamond' | 'square', x: number, y: number, color: string) {
  if (marker === 'circle') return <circle cx={x} cy={y} r="4.5" fill="#20251f" stroke={color} strokeWidth="2.5" />;
  if (marker === 'diamond') return <path d={'M ' + x + ' ' + (y - 5) + ' L ' + (x + 5) + ' ' + y + ' L ' + x + ' ' + (y + 5) + ' L ' + (x - 5) + ' ' + y + ' Z'} fill="#20251f" stroke={color} strokeWidth="2.5" />;
  return <rect x={x - 4} y={y - 4} width="8" height="8" rx="1" fill="#20251f" stroke={color} strokeWidth="2.5" />;
}

export function DartsAverageChart({ matches }: { matches: Match[] }) {
  const days = getDailyValues(matches);
  const left = 48;
  const right = 704;
  const top = 16;
  const bottom = 194;
  const allValues = days.flatMap((day) => [day.max, day.min, day.mean]);
  const dataMin = Math.min(...allValues);
  const dataMax = Math.max(...allValues);
  const padding = Math.max((dataMax - dataMin) * 0.16, Math.max(dataMax * 0.06, 1));
  const axisMin = Math.max(0, dataMin - padding);
  const axisMax = dataMax + padding;
  const y = (value: number) => bottom - ((value - axisMin) / (axisMax - axisMin || 1)) * (bottom - top);
  const ticks = Array.from({ length: 5 }, (_, index) => axisMax - (index / 4) * (axisMax - axisMin));
  const labelStep = Math.max(1, Math.ceil((days.length - 1) / 4));
  const labelIndices = new Set(days.map((_, index) => index).filter((index) => index === 0 || index === days.length - 1 || index % labelStep === 0));

  return (
    <section className="panel darts-panel darts-average-panel">
      <div className="darts-average-heading">
        <div>
          <h2>Średnie na dzień</h2>
          <p className="darts-muted">Ukończone legi X01 · jedna średnia lega to jedna obserwacja.</p>
        </div>
      </div>
      {days.length === 0 ? (
        <p className="darts-average-empty">Wykres pojawi się po ukończeniu pierwszego lega X01.</p>
      ) : (
        <>
          <div className="darts-average-legend" aria-label="Serie wykresu">
            {series.map((item) => <span className="darts-average-legend-item" key={item.key}>
              <i style={{ backgroundColor: item.color }} aria-hidden="true" />
              {item.label}
            </span>)}
          </div>
          <div className="darts-average-chart-scroll">
            <svg className="darts-average-chart-svg" viewBox="0 0 720 242" role="img" aria-labelledby="darts-average-title darts-average-description">
              <title id="darts-average-title">Średnie legów X01 w kolejnych dniach</title>
              <desc id="darts-average-description">Wykres maksymalnej, minimalnej i średniej ze średnich ukończonych legów dla każdego dnia.</desc>
              {ticks.map((tick, index) => {
                const tickY = y(tick);
                return <g key={index}>
                  <line x1={left} x2={right} y1={tickY} y2={tickY} className="darts-average-grid" />
                  <text x={left - 9} y={tickY + 4} textAnchor="end" className="darts-average-axis-label">{valueFormat.format(tick)}</text>
                </g>;
              })}
              {series.map((item) => {
                const points = days.map((day, index) => ({ day, x: pointX(index, days.length, left, right), y: y(day[item.key]) }));
                const polyline = points.map((point) => point.x + ',' + point.y).join(' ');
                return <g key={item.key}>
                  {points.length > 1 && <polyline points={polyline} fill="none" stroke={item.color} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />}
                  {points.map((point, index) => <g key={point.day.date + '-' + index}>
                    <title>{item.label}: {valueFormat.format(point.day[item.key])}, {fullDateFormat.format(new Date(point.day.date + 'T12:00:00'))}, legów: {point.day.legs}</title>
                    {markerShape(item.marker, point.x, point.y, item.color)}
                  </g>)}
                </g>;
              })}
              {days.map((day, index) => labelIndices.has(index) && (
                <text key={day.date} x={pointX(index, days.length, left, right)} y="222" textAnchor="middle" className="darts-average-axis-label">
                  {dateFormat.format(new Date(day.date + 'T12:00:00'))}
                </text>
              ))}
            </svg>
          </div>
          <p className="darts-average-note">Średnia dzienna to średnia arytmetyczna ze średnich wszystkich ukończonych legów tego dnia.</p>
        </>
      )}
    </section>
  );
}
