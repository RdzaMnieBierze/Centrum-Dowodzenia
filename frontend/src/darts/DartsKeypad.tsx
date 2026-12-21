import { useState } from 'react';
import { DART_FIELDS, dartLabel, type Dart, type Multiplier } from './game';

type Props = {
  draft: Dart[];
  points: number;
  remaining: number;
  outcome: 'scored' | 'bust' | 'checkout';
  onDraftChange: (draft: Dart[]) => void;
  onSave: () => void;
};

const multipliers = [1, 2, 3] as const;

export function DartsKeypad({ draft, points, remaining, outcome, onDraftChange, onSave }: Props) {
  const [multiplier, setMultiplier] = useState<Multiplier>(1);
  const ready = draft.length === 3 || outcome !== 'scored';

  function addDart(field: number) {
    if (ready || (field === 25 && multiplier === 3)) return;
    onDraftChange([...draft, { field, multiplier: field ? multiplier : 1 }]);
    setMultiplier(1);
  }

  return (
    <>
      <div className="darts-draft" aria-label="Lotki w kolejce">
        {multipliers.map((position, index) => {
          const dart = draft[index];
          return dart ? (
            <button key={position} className="darts-button darts-draft-hit" type="button"
              aria-label={`Usuń lotkę ${position}: ${dartLabel(dart)}`}
              onClick={() => onDraftChange(draft.filter((_, dartIndex) => dartIndex !== index))}>
              {dartLabel(dart)} <span aria-hidden="true">×</span>
            </button>
          ) : <span className="darts-draft-empty" key={position}>Lotka {position}</span>;
        })}
      </div>

      <fieldset className="darts-fieldset">
        <legend>Mnożnik kolejnej lotki</legend>
        <div className="darts-segments">
          {multipliers.map((value) => (
            <button key={value} className="darts-button" type="button" aria-pressed={value === multiplier}
              onClick={() => setMultiplier(value)} disabled={ready}>×{value}</button>
          ))}
        </div>
      </fieldset>

      <div className="darts-pad" role="group" aria-label="Pola tarczy">
        {DART_FIELDS.map((field) => (
          <button key={field} type="button" className={`darts-button${field === 25 ? ' darts-bull' : ''}`}
            disabled={ready || (field === 25 && multiplier === 3)} onClick={() => addDart(field)}>
            {field === 25 && multiplier === 2 ? 'Bull (50)' : field}
          </button>
        ))}
        <button className="darts-button darts-miss" type="button" onClick={() => addDart(0)} disabled={ready}>Pudło (0)</button>
      </div>

      <div className="darts-save-row">
        <div className="darts-preview" role="status">
          <strong>{outcome === 'bust' ? 'Bust · 0 pkt' : `${points} pkt`}</strong>
          <span>{outcome === 'checkout' ? 'Zamknięcie lega' : `Po kolejce zostanie ${remaining} pkt`}</span>
        </div>
        <button className="darts-button darts-primary" type="button" onClick={onSave} disabled={!ready}>Zapisz kolejkę</button>
      </div>
    </>
  );
}
