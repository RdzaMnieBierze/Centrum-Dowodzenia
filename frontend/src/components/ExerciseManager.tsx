import { useState, type FormEvent } from 'react';
import { api } from '../api';
import type { Exercise, TrackingType } from '../types';

type Props = {
  onCreated: (exercise: Exercise) => void;
  onNotice: (message: string, error?: boolean) => void;
};

const trackingOptions: Array<{ value: TrackingType; label: string }> = [
  { value: 'reps', label: 'Powtórzenia' },
  { value: 'duration', label: 'Czas' },
  { value: 'distance_duration', label: 'Dystans + czas' },
  { value: 'weighted_reps', label: 'Ciężar + powtórzenia' },
];

export function ExerciseManager({ onCreated, onNotice }: Props) {
  const [name, setName] = useState('');
  const [trackingType, setTrackingType] = useState<TrackingType>('reps');
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      onNotice('Podaj nazwę ćwiczenia', true);
      return;
    }

    setSaving(true);
    try {
      const exercise = await api.createExercise(cleanName, trackingType);
      onCreated(exercise);
      setName('');
      onNotice(`Dodano ćwiczenie: ${exercise.name}`);
    } catch (error) {
      onNotice(error instanceof Error ? error.message : 'Nie udało się dodać ćwiczenia', true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <details className="panel exercise-manager-panel collapsible-panel">
      <summary className="collapsible-summary manager-summary">
        <div><p className="eyebrow">Własne ćwiczenia</p><h2>Dodaj ćwiczenie</h2></div>
        <span className="stats-caption">nowe</span>
      </summary>
      <form className="exercise-manager-form" onSubmit={(event) => void submit(event)}>
        <label><span>Nazwa ćwiczenia</span><input value={name} onChange={(event) => setName(event.target.value)} maxLength={80} placeholder="np. Wspinaczka" /></label>
        <label><span>Rodzaj wyniku</span><select value={trackingType} onChange={(event) => setTrackingType(event.target.value as TrackingType)}>{trackingOptions.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label>
        <button className="stats-filter-button" type="submit" disabled={saving}>{saving ? 'Zapisywanie…' : 'Dodaj ćwiczenie'}</button>
      </form>
    </details>
  );
}
