import type { DartsStatistics } from './types';

type FieldStatistic = DartsStatistics['fields'][number];
type Multiplier = 'single' | 'double' | 'triple';

const fieldOrder = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
const cx = 260;
const cy = 260;
const maxRadius = 190;
const labelRadius = 220;
const percentFormat = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 1 });

const rings: Array<{ outer: number; inner: number; multiplier: Multiplier; label: boolean; ringName: string }> = [
  { outer: 190, inner: 169, multiplier: 'double', label: true, ringName: 'podwójne' },
  { outer: 169, inner: 122, multiplier: 'single', label: true, ringName: 'pojedyncze zewnętrzne' },
  { outer: 122, inner: 99, multiplier: 'triple', label: true, ringName: 'potrójne' },
  { outer: 99, inner: 40, multiplier: 'single', label: false, ringName: 'pojedyncze wewnętrzne' },
];

function polar(radius: number, degrees: number) {
  const angle = degrees * Math.PI / 180;
  return { x: cx + radius * Math.cos(angle), y: cy + radius * Math.sin(angle) };
}

function sectorPath(outerRadius: number, innerRadius: number, startAngle: number, endAngle: number) {
  const outerStart = polar(outerRadius, startAngle);
  const outerEnd = polar(outerRadius, endAngle);
  const innerEnd = polar(innerRadius, endAngle);
  const innerStart = polar(innerRadius, startAngle);
  return [
    'M', outerStart.x, outerStart.y,
    'A', outerRadius, outerRadius, 0, 0, 1, outerEnd.x, outerEnd.y,
    'L', innerEnd.x, innerEnd.y,
    'A', innerRadius, innerRadius, 0, 0, 0, innerStart.x, innerStart.y,
    'Z',
  ].join(' ');
}

function multiplierPercent(field: FieldStatistic | undefined, multiplier: Multiplier, dartsThrown: number) {
  return !field || dartsThrown <= 0 ? null : field[multiplier] / dartsThrown * 100;
}

function hexRgb(hex: string) {
  return [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16));
}

function heatColor(value: number | null, maximum: number) {
  if (value === null || maximum <= 0) return '#202720';
  const position = Math.max(0, Math.min(1, value / maximum));
  const stops: Array<{ at: number; color: string }> = [
    { at: 0, color: '#29332b' },
    { at: 0.38, color: '#4d8c62' },
    { at: 0.72, color: '#d7b76f' },
    { at: 1, color: '#d96858' },
  ];
  const upperIndex = Math.max(1, stops.findIndex((stop) => stop.at >= position));
  const lower = stops[upperIndex - 1];
  const upper = stops[upperIndex];
  const amount = Math.max(0, Math.min(1, (position - lower.at) / (upper.at - lower.at)));
  const from = hexRgb(lower.color);
  const to = hexRgb(upper.color);
  return '#' + from.map((channel, index) => Math.round(channel + (to[index] - channel) * amount).toString(16).padStart(2, '0')).join('');
}

function shareLabel(value: number | null) {
  return value === null ? '—' : percentFormat.format(value) + '%';
}

export function DartsBoardHeatmap({ fields, dartsThrown }: { fields: FieldStatistic[]; dartsThrown: number }) {
  const byField = new Map<number, FieldStatistic>(fields.map((field): [number, FieldStatistic] => [field.field, field]));
  const allMultiplierShares = fields.flatMap((field) => [
    multiplierPercent(field, 'single', dartsThrown),
    multiplierPercent(field, 'double', dartsThrown),
    field.field === 25 ? null : multiplierPercent(field, 'triple', dartsThrown),
  ]).filter((value): value is number => value !== null);
  const maximum = allMultiplierShares.length ? Math.max(...allMultiplierShares) : 0;
  const hasData = dartsThrown > 0;
  const bull = byField.get(25);
  const bullSingle = multiplierPercent(bull, 'single', dartsThrown);
  const bullDouble = multiplierPercent(bull, 'double', dartsThrown);
  const bullColor = heatColor(bullSingle, maximum);
  const outerBullColor = heatColor(bullDouble, maximum);

  return (
    <section className="darts-heatmap" aria-labelledby="darts-heatmap-heading">
      <div className="darts-heatmap-heading">
        <h3 id="darts-heatmap-heading">Heatmapa tarczy</h3>
        <p>Udział każdego pola i mnożnika we wszystkich lotkach.</p>
      </div>
      <div className="darts-heatmap-multiplier-key" aria-label="Położenie mnożników na tarczy">
        <span><b>×2</b> zewnętrzny pierścień</span>
        <span><b>×3</b> potrójne</span>
        <span><b>×1</b> pojedyncze pola</span>
      </div>
      <div className="darts-heatmap-scale" aria-label="Skala intensywności trafień">
        <span>0%</span><span className="darts-heatmap-gradient" aria-hidden="true" />
        <span>{hasData ? percentFormat.format(maximum) + '%' : '—'}</span>
      </div>
      <div className="darts-heatmap-scroll">
        <svg className="darts-heatmap-svg" viewBox="0 0 520 520" role="img" aria-labelledby="darts-board-title darts-board-description">
          <title id="darts-board-title">Rozkład trafień na tarczy według mnożników</title>
          <desc id="darts-board-description">W każdym polu procenty ×1, ×2 i ×3 pokazują udział danego mnożnika we wszystkich lotkach. Zewnętrzne etykiety podają sumę trafień w całe pole.</desc>
          <circle cx={cx} cy={cy} r={maxRadius + 2} className="darts-heatmap-board-edge" />
          {fieldOrder.map((field, index) => {
            const statistic = byField.get(field);
            const centerAngle = -90 + index * 18;
            return <g key={field}>
              {rings.map((ring) => {
                const share = multiplierPercent(statistic, ring.multiplier, dartsThrown);
                const fill = heatColor(share, maximum);
                const point = polar((ring.outer + ring.inner) / 2, centerAngle);
                return <g key={ring.ringName}>
                  <path
                    d={sectorPath(ring.outer, ring.inner, centerAngle - 9, centerAngle + 9)}
                    fill={fill}
                    className="darts-heatmap-sector"
                  />
                  <title>Pole {field}, ×{ring.multiplier === 'single' ? '1' : ring.multiplier === 'double' ? '2' : '3'}: {shareLabel(share)}</title>
                  {ring.label && <text x={point.x} y={point.y + 2.5} textAnchor="middle"
                    className={'darts-heatmap-multiplier-label darts-heatmap-multiplier-' + ring.multiplier}>
                    {shareLabel(share)}
                  </text>}
                </g>;
              })}
              <title>Pole {field}: {shareLabel(statistic?.percent_of_darts ?? null)} wszystkich lotek</title>
            </g>;
          })}
          <circle cx={cx} cy={cy} r="40" fill={outerBullColor} className="darts-heatmap-bull" />
          <circle cx={cx} cy={cy} r="18" fill={bullColor} className="darts-heatmap-bull darts-heatmap-bull-inner" />
          <text x={cx} y={cy - 24} textAnchor="middle" className="darts-heatmap-bull-label">
            <tspan x={cx}>×2 {shareLabel(bullDouble)}</tspan>
          </text>
          <text x={cx} y={cy - 2} textAnchor="middle" className="darts-heatmap-bull-label darts-heatmap-bull-label-inner">
            <tspan x={cx}>×1</tspan><tspan x={cx} dy="7">{shareLabel(bullSingle)}</tspan>
          </text>
          {fieldOrder.map((field, index) => {
            const point = polar(labelRadius, -90 + index * 18);
            const share = byField.get(field)?.percent_of_darts ?? null;
            return <text key={field} x={point.x} y={point.y - 2} textAnchor="middle" className="darts-heatmap-label">
              <tspan x={point.x}>{field}</tspan><tspan x={point.x} dy="10">{shareLabel(share)}</tspan>
            </text>;
          })}
        </svg>
      </div>
      <p className="darts-heatmap-note">{hasData
        ? 'Liczby w pierścieniach to udziały ×1, ×2 i ×3. Podpis zewnętrzny sumuje całe pole; ×1 obejmuje oba pojedyncze pierścienie. Pudła są wliczone do podstawy procentowej.'
        : 'Heatmapa pokaże rozkład po zapisaniu rzutów.'}</p>
    </section>
  );
}
