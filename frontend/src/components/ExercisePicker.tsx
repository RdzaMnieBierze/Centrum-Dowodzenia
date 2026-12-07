import { useEffect, useMemo, useRef, useState } from 'react';
import type { EntityId, Exercise } from '../types';

type Props = {
  exercises: Exercise[];
  selectedIds: EntityId[];
  onAdd: (ids: EntityId[]) => void;
};

function trackingLabel(type: Exercise['tracking_type']): string {
  if (type === 'duration') return 'stoper';
  if (type === 'distance_duration') return 'dystans + czas';
  if (type === 'weighted_reps') return 'ciężar + powtórzenia';
  return 'powtórzenia';
}

export function ExercisePicker({ exercises, selectedIds, onAdd }: Props) {
  const [query, setQuery] = useState('');
  const [pendingIds, setPendingIds] = useState<EntityId[]>([]);
  const [open, setOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement>(null);
  const visibleExercises = useMemo(() => exercises.filter((exercise) => exercise.name.toLowerCase().includes(query.trim().toLowerCase())), [exercises, query]);

  useEffect(() => {
    function closeOnOutsideClick(event: MouseEvent) {
      if (pickerRef.current && !pickerRef.current.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', closeOnOutsideClick);
    return () => document.removeEventListener('mousedown', closeOnOutsideClick);
  }, []);

  function togglePending(id: EntityId) {
    if (selectedIds.includes(id)) return;
    setPendingIds((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id]);
    // Keep the combobox open so multiple exercises can be selected in one pass.
    setOpen(true);
  }

  function addSelected() {
    if (!pendingIds.length) return;
    onAdd(pendingIds);
    setPendingIds([]);
    setQuery('');
    setOpen(false);
  }

  return (
    <div className="exercise-picker" ref={pickerRef}>
      <div className="combobox-row">
        <input
          className="picker-input"
          type="search"
          value={query}
          placeholder="Szukaj ćwiczenia…"
          role="combobox"
          aria-expanded={open}
          onFocus={() => setOpen(true)}
          onChange={(event) => { setQuery(event.target.value); setOpen(true); }}
        />
        <button className="picker-add-button" type="button" onClick={addSelected}>Dodaj</button>
      </div>
      {open && (
        <div className="exercise-options open" role="listbox">
          {visibleExercises.length ? visibleExercises.map((exercise) => {
            const pending = pendingIds.includes(exercise.id);
            const selected = selectedIds.includes(exercise.id);
            return (
              <button
                className={`exercise-option${pending ? ' pending' : ''}${selected ? ' selected' : ''}`}
                type="button"
                role="option"
                aria-selected={pending || selected}
                disabled={selected}
                key={exercise.id}
                onClick={() => togglePending(exercise.id)}
              >
                <span className="exercise-option-name"><span className="exercise-option-check">✓</span>{exercise.name}</span>
                <small>{pending ? 'wybrane' : selected ? 'już dodane' : trackingLabel(exercise.tracking_type)}</small>
              </button>
            );
          }) : <div className="empty">Nie znaleziono ćwiczenia.</div>}
        </div>
      )}
      <p className="picker-hint">Zaznacz ćwiczenia na liście, a potem kliknij „Dodaj”. Każde ma własne serie.</p>
    </div>
  );
}
