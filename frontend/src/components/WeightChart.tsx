import type { ProfileSummary } from '../types';
import { formatDate } from '../utils';

type Props = {
  weights: ProfileSummary['weights'];
};

export function WeightChart({ weights }: Props) {
  if (!weights.length) return <div className="empty">Dodaj pierwszy pomiar, żeby zobaczyć wykres.</div>;

  const points = [...weights].sort((a, b) => a.measurement_date.localeCompare(b.measurement_date));
  const width = 720;
  const height = 300;
  const padding = { top: 24, right: 24, bottom: 58, left: 48 };
  const chartWidth = width - padding.left - padding.right;
  const chartHeight = height - padding.top - padding.bottom;
  const rawMin = Math.min(...points.map((point) => point.weight_kg));
  const rawMax = Math.max(...points.map((point) => point.weight_kg));
  const minWeight = Math.floor((rawMin - (rawMax === rawMin ? 1 : 0.5)) * 10) / 10;
  const maxWeight = Math.ceil((rawMax + (rawMax === rawMin ? 1 : 0.5)) * 10) / 10;
  const range = maxWeight - minWeight || 1;
  const x = (index: number) => points.length === 1 ? padding.left + chartWidth / 2 : padding.left + (index / (points.length - 1)) * chartWidth;
  const y = (weight: number) => padding.top + ((maxWeight - weight) / range) * chartHeight;
  const line = points.map((point, index) => `${x(index)},${y(point.weight_kg)}`).join(' ');
  const ticks = Array.from({ length: 5 }, (_, index) => maxWeight - (range / 4) * index);
  const labelIndexes = points.length <= 6 ? points.map((_, index) => index) : [0, Math.floor((points.length - 1) / 2), points.length - 1];

  return (
    <div className="weight-chart-wrap">
      <svg className="weight-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Wykres historii wagi">
        {ticks.map((tick) => <g key={tick}><line className="chart-grid-line" x1={padding.left} x2={width - padding.right} y1={y(tick)} y2={y(tick)} /><text className="chart-axis-label" x={padding.left - 10} y={y(tick) + 4} textAnchor="end">{tick.toFixed(1)}</text></g>)}
        <polyline className="chart-line" points={line} />
        {points.map((point, index) => <circle className="chart-point" cx={x(index)} cy={y(point.weight_kg)} r="5" key={`${point.measurement_date}-${point.weight_kg}`}><title>{formatDate(point.measurement_date)}: {point.weight_kg} kg</title></circle>)}
        {labelIndexes.map((index) => <text className="chart-date-label" x={x(index)} y={height - 20} textAnchor="middle" key={points[index].measurement_date}>{formatDate(points[index].measurement_date).replace(/ \d{4}$/, '')}</text>)}
      </svg>
    </div>
  );
}
