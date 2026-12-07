import { useEffect, useState } from 'react';
import { api } from '../api';
import type { EntityId, Exercise, WorkoutDay, WorkoutSession } from '../types';
import { formatDayLabel, formatDuration, isFutureDate } from '../utils';
import { Calendar } from './Calendar';
import { ExerciseManager } from './ExerciseManager';
import { ExercisePicker } from './ExercisePicker';
import { ExerciseStats } from './ExerciseStats';
import { SessionTimer } from './SessionTimer';

type Props = {
  date: string;
  month: Date;
  calendarDays: Awaited<ReturnType<typeof api.calendar>>['days'];
  exercises: Exercise[];
  workout: WorkoutDay;
  onDateChange: (date: string) => void;
  onMonthChange: (offset: number) => void;
  onRefresh: () => Promise<void>;
  onExerciseCreated: (exercise: Exercise) => void;
  onNotice: (message: string, error?: boolean) => void;
};

function trackingLabel(type: Exercise['tracking_type']): string {
  if (type === 'duration') return 'czas';
  if (type === 'distance_duration') return 'dystans + czas';
  if (type === 'weighted_reps') return 'ciężar + powtórzenia';
  return 'powtórzenia';
}

function setValue(exercise: WorkoutDay['exercises'][number], set: WorkoutDay['exercises'][number]['sets'][number]): string {
  if (exercise.tracking_type === 'duration') return formatDuration(set.duration_seconds);
  if (exercise.tracking_type === 'distance_duration') return `${set.distance_km} km · ${formatDuration(set.duration_seconds)}`;
  if (exercise.tracking_type === 'weighted_reps') return `${set.weight_kg} kg × ${set.repetitions}`;
  return `${set.repetitions} powt.`;
}

function ExerciseCard({ exercise, date, disabled, onSaved, onNotice }: {
  exercise: Exercise;
  date: string;
  disabled: boolean;
  onSaved: () => Promise<void>;
  onNotice: (message: string, error?: boolean) => void;
}) {
  const [repetitions, setRepetitions] = useState('');
  const [weight, setWeight] = useState('');
  const [distance, setDistance] = useState('');
  const [minutes, setMinutes] = useState('');
  const [durationSeconds, setDurationSeconds] = useState(0);
  const [timerRunning, setTimerRunning] = useState(false);

  function toggleTimer() {
    setTimerRunning((value) => !value);
  }

  function resetTimer() {
    setTimerRunning(false);
    setDurationSeconds(0);
  }

  async function saveSet() {
    const payload: Record<string, number | string> = { exercise_id: exercise.id };
    if (exercise.tracking_type === 'duration') payload.duration_seconds = durationSeconds;
    else if (exercise.tracking_type === 'distance_duration') {
      payload.distance_km = Number(distance) || 0;
      payload.duration_seconds = Math.round((Number(minutes) || 0) * 60);
    } else if (exercise.tracking_type === 'weighted_reps') {
      payload.weight_kg = Number(weight) || 0;
      payload.repetitions = Number(repetitions) || 0;
    } else payload.repetitions = Number(repetitions) || 0;

    try {
      await api.addSet(date, payload);
      setRepetitions('');
      setWeight('');
      setDistance('');
      setMinutes('');
      resetTimer();
      await onSaved();
      onNotice(`Zapisano serię: ${exercise.name}`);
    } catch (error) {
      onNotice(error instanceof Error ? error.message : 'Nie udało się zapisać serii', true);
    }
  }

  // The timer is intentionally local to the exercise card; the workout timer is separate.
  useEffect(() => {
    if (!timerRunning) return undefined;
    const timer = window.setInterval(() => setDurationSeconds((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [timerRunning]);

  return (
    <article className="exercise-tile">
      <div className="exercise-tile-head"><span className="exercise-tile-name">{exercise.name}</span><span className="exercise-type">{trackingLabel(exercise.tracking_type)}</span></div>
      {exercise.tracking_type === 'duration' && <>
        <div className="timer-display">{formatDuration(durationSeconds)}</div>
        <div className="timer-controls"><button className="timer-button" type="button" disabled={disabled} onClick={toggleTimer}>{timerRunning ? 'Stop' : 'Start'}</button><button className="timer-button" type="button" disabled={disabled} onClick={resetTimer}>Reset</button></div>
      </>}
      {exercise.tracking_type === 'distance_duration' && <div className="field-row"><label><span className="field-label">Dystans (km)</span><input value={distance} onChange={(event) => setDistance(event.target.value)} type="number" min="0" step="0.01" placeholder="0" /></label><label><span className="field-label">Czas (min)</span><input value={minutes} onChange={(event) => setMinutes(event.target.value)} type="number" min="0" step="0.1" placeholder="0" /></label></div>}
      {exercise.tracking_type === 'weighted_reps' && <div className="field-row"><label><span className="field-label">Ciężar (kg)</span><input value={weight} onChange={(event) => setWeight(event.target.value)} type="number" min="0" step="0.5" placeholder="0" /></label><label><span className="field-label">Powtórzenia</span><input value={repetitions} onChange={(event) => setRepetitions(event.target.value)} type="number" min="0" placeholder="0" /></label></div>}
      {exercise.tracking_type === 'reps' && <input value={repetitions} onChange={(event) => setRepetitions(event.target.value)} type="number" min="0" placeholder="Powtórzenia" />}
      <button className="add-set-button" type="button" disabled={disabled} onClick={() => void saveSet()}>＋ Zapisz serię</button>
    </article>
  );
}

export function WorkoutView({ date, month, calendarDays, exercises, workout, onDateChange, onMonthChange, onRefresh, onExerciseCreated, onNotice }: Props) {
  const [selectedIds, setSelectedIds] = useState<EntityId[]>([]);
  const future = isFutureDate(date);
  const selectedExercises = exercises.filter((exercise) => selectedIds.includes(exercise.id));
  const totalSets = workout.exercises.reduce((total, exercise) => total + exercise.sets.length, 0);
  const hasWorkout = workout.completed || workout.exercises.length > 0 || workout.session.active_seconds > 0 || workout.session.break_seconds > 0;

  async function completeDay() {
    try {
      await api.completeDay(date, !workout.completed);
      await onRefresh();
      onNotice(workout.completed ? 'Odhaczenie cofnięte' : 'Dzień zaliczony');
    } catch (error) {
      onNotice(error instanceof Error ? error.message : 'Nie udało się zmienić statusu dnia', true);
    }
  }

  async function deleteWorkout() {
    if (!hasWorkout || future || !window.confirm('Usunąć cały trening z tego dnia razem z czasem i seriami?')) return;
    try {
      await api.deleteWorkout(date);
      await onRefresh();
      onNotice('Cały trening został usunięty');
    } catch (error) {
      onNotice(error instanceof Error ? error.message : 'Nie udało się usunąć całego treningu', true);
    }
  }

  async function deleteSet(setId: EntityId) {
    if (!window.confirm('Usunąć tę serię?')) return;
    try {
      await api.deleteSet(setId);
      await onRefresh();
      onNotice('Seria usunięta');
    } catch (error) {
      onNotice(error instanceof Error ? error.message : 'Nie udało się usunąć serii', true);
    }
  }

  return (
    <main className="layout">
      <Calendar month={month} selectedDate={date} days={calendarDays} onMonthChange={onMonthChange} onSelectDate={onDateChange} />
      <section className="panel workout-panel">
        <div className="workout-toolbar"><span>Trening z tego dnia</span><button className="danger-button" type="button" disabled={!hasWorkout || future} onClick={() => void deleteWorkout()}>Usuń cały trening</button></div>
        <div className="panel-heading"><div><h2>{workout.completed ? 'Dzień zaliczony' : 'Plan na dziś'}</h2><div className="selected-date">{formatDayLabel(date)}</div></div></div>
        <div className="completion"><div className="completion-copy"><span className="completion-icon">✓</span><span>{workout.completed ? 'Świetna robota — dzień zaliczony' : 'Dzień jeszcze niezaliczony'}</span></div><button type="button" disabled={future} onClick={() => void completeDay()}>{workout.completed ? 'Cofnij' : 'Odhacz dzień'}</button></div>
        <SessionTimer key={date} date={date} initialSession={workout.session} onSave={async (active, breaks) => { await api.saveSession(date, active, breaks); }} />
        <div className="form-title"><h3>Dodaj ćwiczenia</h3><span>wybierz kilka naraz</span></div>
        <ExercisePicker exercises={exercises} selectedIds={selectedIds} onAdd={(ids) => setSelectedIds((current) => [...new Set([...current, ...ids])])} />
        <div className="selected-exercises">{selectedExercises.length ? selectedExercises.map((exercise) => <ExerciseCard key={exercise.id} exercise={exercise} date={date} disabled={future} onSaved={onRefresh} onNotice={onNotice} />) : <div className="empty">Nie wybrano jeszcze ćwiczeń.</div>}</div>
        <div className="sets-heading"><h3>Zapisane serie</h3><span className="set-count">{totalSets} {totalSets === 1 ? 'seria' : 'serii'}</span></div>
        <div className="sets-list">
          {workout.exercises.length ? workout.exercises.map((exercise) => <div className="history-group" key={exercise.id}>
            <div className="history-heading"><h4>{exercise.name}</h4><small>{trackingLabel(exercise.tracking_type)}</small></div>
            {exercise.sets.map((set) => <div className="history-set" key={set.id}><span className="set-number">{set.number}</span><span className="set-value"><strong>{setValue(exercise, set)}</strong></span><button className="delete-button" type="button" aria-label="Usuń serię" onClick={() => void deleteSet(set.id)}>×</button></div>)}
          </div>) : <div className="empty">Nie ma jeszcze serii na ten dzień.</div>}
        </div>
      </section>
      <ExerciseStats exercises={exercises} onNotice={onNotice} />
      <ExerciseManager onCreated={onExerciseCreated} onNotice={onNotice} />
    </main>
  );
}
