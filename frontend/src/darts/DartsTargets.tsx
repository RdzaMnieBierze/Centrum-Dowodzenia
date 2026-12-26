import { useEffect, useState } from 'react';
import { bingoLine, dartColor, dartLabel, formatTime, type Dart } from './game';

export function BingoCard({ card, marks }: { card: Dart[]; marks: number[] }) {
  const line = bingoLine(marks);
  return (
    <div className="darts-bingo" role="group" aria-label="Plansza Bingo">
      {card.map((dart, index) => {
        const marked = marks.includes(index);
        const label = dartLabel(dart);
        return (
          <span key={index} data-color={dartColor(dart)} data-marked={marked} data-line={line?.includes(index)}
            aria-label={`${label} · ${marked ? 'trafione' : 'do trafienia'}`}>
            {label}{marked && <small aria-hidden="true">✓</small>}
          </span>
        );
      })}
    </div>
  );
}

type ClockProps = {
  startedAt?: number;
  target: number;
  disabled: boolean;
  onThrow: (field?: number) => void;
};

export function DartsClock({ startedAt, target, disabled, onThrow }: ClockProps) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (startedAt === undefined) return;
    const timer = window.setInterval(() => setNow(Date.now()), 50);
    return () => window.clearInterval(timer);
  }, [startedAt]);

  return (
    <div className="darts-clock">
      <strong role="timer">{formatTime(startedAt === undefined ? 0 : Math.max(0, now - startedAt))}</strong>
      <div className="darts-clock-track" aria-label={`Trafione numery · ${target - 1} z 20`}>
        {Array.from({ length: 20 }, (_, i) => <span key={i} data-hit={i + 1 < target} />)}
      </div>
      <p className="darts-muted">Trafiaj po kolei od 1 do 20. Liczy się numer sektora. Stoper zatrzyma się po trafieniu 20.</p>
      {startedAt === undefined
        ? <button className="darts-button darts-primary" type="button" disabled={disabled} onClick={() => onThrow()}>Uruchom stoper</button>
        : <div className="darts-clock-actions">
            <button type="button" className="darts-button darts-primary" disabled={disabled} onClick={() => onThrow(target)}>Trafiono {target}</button>
            <button type="button" className="darts-button" disabled={disabled} onClick={() => onThrow(0)}>Pudło</button>
          </div>}
    </div>
  );
}
