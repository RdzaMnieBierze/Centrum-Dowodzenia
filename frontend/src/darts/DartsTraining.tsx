import { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { dartColor, DART_FIELDS, dartLabel, formatTime, type Dart, type Multiplier } from './game';
import { newMatchId } from './session';
import type { DartsTrainingDrillId, DartsTrainingSession, DartsTrainingThrow } from './types';
import {
  CHECKOUT_TARGETS, DOUBLES_TARGETS, TRAINING_DRILLS, checkoutProgress, clockTarget,
  completedDrillCount, dartPoints, drillName, nextTrainingRound, sessionSummary, trainingComplete,
} from './training';

const dateFormat = new Intl.DateTimeFormat('pl-PL', { dateStyle: 'medium', timeStyle: 'short' });
const multipliers: Multiplier[] = [1, 2, 3];

function elapsed(createdAt: string, endAt: string | null, now: number) {
  const end = endAt ? Date.parse(endAt) : now;
  const milliseconds = Math.max(0, end - Date.parse(createdAt));
  return formatTime(milliseconds);
}

function liveMetric(drillId: DartsTrainingDrillId, throws: DartsTrainingThrow[]) {
  if (drillId === 'twenty') {
    const hits = throws.filter(({ dart }) => dart.field === 20).length;
    const triples = throws.filter(({ dart }) => dart.field === 20 && dart.multiplier === 3).length;
    return { label: '20 · trafienia', value: `${hits}/${throws.length} · T20 ${triples}` };
  }
  if (drillId === 'clock') {
    const target = clockTarget(throws);
    return { label: 'Postęp', value: target > 20 ? '20 z 20' : `${target - 1} z 20 pól` };
  }
  if (drillId === 'scoring') {
    const totals = Array.from({ length: Math.max(1, Math.ceil(throws.length / 3)) }, (_, round) =>
      throws.filter((item) => item.round === round).reduce((sum, item) => sum + dartPoints(item.dart), 0));
    const points = throws.reduce((sum, item) => sum + dartPoints(item.dart), 0);
    const highVisits = totals.filter((value) => value >= 60).length;
    return { label: 'Średnia kolejki', value: `${totals.length ? Math.round(points / totals.length) : 0} pkt · ${highVisits} wizyt 60+` };
  }
  if (drillId === 'doubles') {
    const hits = DOUBLES_TARGETS.filter((target, round) =>
      throws.some((item) => item.round === round && item.dart.field === target && item.dart.multiplier === 2)).length;
    return { label: 'Trafione doubles', value: `${hits}/${DOUBLES_TARGETS.length}` };
  }
  const progress = checkoutProgress(throws);
  return { label: 'Zamknięte zejścia', value: `${progress.hits}/${progress.completed} · zostało ${Math.max(0, progress.total - progress.completed)}` };
}

function targetInfo(drillId: DartsTrainingDrillId, throws: DartsTrainingThrow[]) {
  const round = nextTrainingRound(drillId, throws);
  if (drillId === 'twenty') return { round, title: '20', detail: 'Traf każde pole 20. Mnożnik też zapisujemy.' };
  if (drillId === 'clock') {
    const target = clockTarget(throws);
    return { round, title: target > 20 ? 'Gotowe' : String(target), detail: target > 20 ? 'Zaliczyłeś cały obwód.' : 'Zalicza się dowolny mnożnik tego pola.' };
  }
  if (drillId === 'scoring') {
    const field = round % 2 === 0 ? 20 : 19;
    return { round, title: `T${field}`, detail: `Kolejka ${round + 1} z 10 · trzy lotki` };
  }
  if (drillId === 'doubles') {
    const target = DOUBLES_TARGETS[round];
    return { round, title: `D${target}`, detail: `Cel ${round + 1} z ${DOUBLES_TARGETS.length} · maksymalnie trzy lotki` };
  }
  const progress = checkoutProgress(throws);
  const target = CHECKOUT_TARGETS[progress.round] ?? CHECKOUT_TARGETS[CHECKOUT_TARGETS.length - 1];
  return { round, title: progress.round >= CHECKOUT_TARGETS.length ? 'Gotowe' : String(target), detail: progress.round >= CHECKOUT_TARGETS.length
    ? 'Wszystkie zejścia zakończone.' : `${progress.dartsUsed}/3 lotek · zostało ${progress.remaining}` };
}

type Props = {
  onPressure: () => void;
};

export function DartsTraining({ onPressure }: Props) {
  const [sessions, setSessions] = useState<DartsTrainingSession[]>([]);
  const [active, setActive] = useState<DartsTrainingSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    api.dartsTrainingSessions()
      .then((items) => { if (alive) setSessions(items); })
      .catch((failure) => { if (alive) setError(failure instanceof Error ? failure.message : 'Nie udało się wczytać treningów'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);

  const unfinished = useMemo(() => sessions.filter((session) => !session.completed_at), [sessions]);
  const history = sessions.filter((session) => !!session.completed_at).slice(0, 8);

  async function start(drillId: DartsTrainingDrillId) {
    setStarting(true);
    setError('');
    try {
      const session = await api.saveDartsTrainingSession(newMatchId(), {
        revision: 0, drill_id: drillId, throws: [], completed: false,
      });
      setSessions((current) => [session, ...current]);
      setActive(session);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Nie udało się rozpocząć treningu');
    } finally {
      setStarting(false);
    }
  }

  function updateSession(session: DartsTrainingSession) {
    setActive(session);
    setSessions((current) => [session, ...current.filter(({ id }) => id !== session.id)]);
  }

  if (active) return <PracticeSession key={active.id} initial={active} onBack={() => setActive(null)} onSaved={updateSession} />;

  return (
    <section className="darts-training">
      <section className="panel darts-panel">
        <div className="darts-board-head">
          <div>
            <p className="eyebrow">Praktyka</p>
            <h2>Ścieżka treningowa</h2>
          </div>
        </div>
        <p className="darts-training-intro">Krótkie, konkretne ćwiczenia. Każdy rzut zapisuje się na profilu, więc możesz wrócić do przerwanej sesji albo porównać wyniki.</p>
        {loading && <p className="darts-muted" role="status">Wczytuję Twoje treningi…</p>}
        {error && <p className="darts-error" role="alert">{error}</p>}
        {unfinished.length > 0 && <div className="darts-training-resume">
          <div><strong>Wróć do treningu</strong><small>Masz zapisane niedokończone próby.</small></div>
          <div className="darts-training-resume-list">
            {unfinished.slice(0, 3).map((session) => (
              <button type="button" className="darts-button" key={session.id} onClick={() => setActive(session)}>
                {drillName(session.drill_id)} · {session.throws.length} lotek
              </button>
            ))}
          </div>
        </div>}
        <div className="darts-training-path">
          {TRAINING_DRILLS.map((drill, index) => {
            const count = completedDrillCount(sessions, drill.id);
            const latest = sessions.find((session) => session.drill_id === drill.id);
            return (
              <article className="darts-training-card" key={drill.id}>
                <span className="darts-training-step">{String(index + 1).padStart(2, '0')}</span>
                <div className="darts-training-card-copy">
                  <div className="darts-training-card-heading"><h3>{drill.title}</h3><span>{drill.dose}</span></div>
                  <p>{drill.subtitle}</p>
                  <small>{drill.description}</small>
                  {latest && <small className="darts-training-last">Ostatnio: {sessionSummary(latest)}{count ? ` · ukończono ${count}×` : ' · w trakcie'}</small>}
                </div>
                <button type="button" className="darts-button darts-primary" onClick={() => latest && !latest.completed_at ? setActive(latest) : void start(drill.id)} disabled={starting || loading}>
                  {latest && !latest.completed_at ? 'Wznów' : 'Start'}
                </button>
              </article>
            );
          })}
        </div>
        <div className="darts-training-rhythm">
          <span>Rytm tygodnia</span>
          <p>Trzy krótkie sesje wystarczą na dobry plan: celność, punktowanie, a potem doubles lub zejścia.</p>
          <div aria-label="Proponowany plan"><span>01 · Celność</span><span>02 · Punktowanie</span><span>03 · Zejścia</span></div>
        </div>
      </section>
      <section className="panel darts-panel">
        <div className="darts-board-head"><div><p className="eyebrow">Pod presją</p><h2>Mecz treningowy 301</h2></div></div>
        <p className="darts-training-intro">Solo, double-out, best of 3. Zapisuje się w historii i statystykach meczów razem z pozostałymi grami X01.</p>
        <div><button type="button" className="darts-button darts-primary" onClick={onPressure}>Rozpocznij 301</button></div>
      </section>
      <section className="panel darts-panel">
        <div className="darts-board-head"><h2>Ostatnie sesje</h2></div>
        {history.length ? <ul className="darts-training-history">
          {history.map((session) => <li key={session.id}>
            <span><strong>{drillName(session.drill_id)}</strong><small>{dateFormat.format(new Date(session.completed_at!))}</small></span>
            <span>{sessionSummary(session)}</span>
          </li>)}
        </ul> : <p className="darts-muted">Po pierwszej próbie pojawi się tu Twoja historia.</p>}
      </section>
    </section>
  );
}

function PracticeSession({
  initial, onBack, onSaved,
}: {
  initial: DartsTrainingSession;
  onBack: () => void;
  onSaved: (session: DartsTrainingSession) => void;
}) {
  const [session, setSession] = useState(initial);
  const [multiplier, setMultiplier] = useState<Multiplier>(1);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now());
  const drill = TRAINING_DRILLS.find((item) => item.id === session.drill_id)!;
  const done = !!session.completed_at;
  const target = targetInfo(session.drill_id, session.throws);
  const complete = trainingComplete(session.drill_id, session.throws);
  const metric = liveMetric(session.drill_id, session.throws);
  const remainingCheckout = session.drill_id === 'checkouts' ? checkoutProgress(session.throws) : null;

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  async function persist(throws: DartsTrainingThrow[], completed: boolean) {
    if (saving || done) return;
    setSaving(true);
    setError('');
    try {
      const saved = await api.saveDartsTrainingSession(session.id, {
        revision: session.revision,
        drill_id: session.drill_id,
        throws,
        completed,
      });
      setSession(saved);
      onSaved(saved);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Nie udało się zapisać rzutu');
    } finally {
      setSaving(false);
    }
  }

  function addDart(field: number) {
    if (saving || done || complete || (field === 25 && multiplier === 3)) return;
    const dart = { field, multiplier: field === 0 ? 1 as const : multiplier };
    const round = nextTrainingRound(session.drill_id, session.throws);
    const throws = [...session.throws, { round, dart }];
    void persist(throws, trainingComplete(session.drill_id, throws));
  }

  function undo() {
    if (saving || done || !session.throws.length) return;
    void persist(session.throws.slice(0, -1), false);
  }

  function finishEarly() {
    if (saving || done || !session.throws.length) return;
    if (window.confirm('Zakończyć tę próbę i zapisać obecny wynik?')) void persist(session.throws, true);
  }

  const targetFields = session.drill_id === 'twenty' ? [20]
    : session.drill_id === 'clock' ? [Math.min(20, clockTarget(session.throws))]
      : session.drill_id === 'scoring' ? [target.round % 2 === 0 ? 20 : 19]
        : session.drill_id === 'doubles' ? [DOUBLES_TARGETS[target.round]]
          : [];

  return (
    <section className="panel darts-panel darts-training-session">
      <div className="darts-board-head">
        <div><p className="eyebrow">Trening · {drill.dose}</p><h2>{drill.title}</h2></div>
        <button type="button" className="darts-button" onClick={onBack}>Ścieżka treningu</button>
      </div>
      <div className="darts-training-session-top">
        <div className="darts-training-target">
          <span>{session.drill_id === 'clock' ? 'NASTĘPNE POLE' : session.drill_id === 'checkouts' ? `ZEJŚCIE ${Math.min(target.round + 1, CHECKOUT_TARGETS.length)} / ${CHECKOUT_TARGETS.length}` : 'CEL'}</span>
          <strong>{target.title}</strong>
          <small>{session.drill_id === 'checkouts' && remainingCheckout && remainingCheckout.round < CHECKOUT_TARGETS.length
            ? `Pozostało ${remainingCheckout.remaining} · ${remainingCheckout.dartsUsed}/3 lotek`
            : target.detail}</small>
        </div>
        <div className="darts-training-live">
          <div><span>Rzuty</span><strong>{session.throws.length}</strong></div>
          <div><span>{metric.label}</span><strong>{metric.value}</strong></div>
          <div><span>Czas</span><strong>{elapsed(session.created_at, session.completed_at, now)}</strong></div>
        </div>
      </div>
      {done ? <div className="darts-training-finished" role="status">
        <strong>Sesja zapisana</strong><span>{sessionSummary(session)}</span>
        <button type="button" className="darts-button darts-primary" onClick={onBack}>Wróć do ścieżki</button>
      </div> : <>
        <p className="darts-training-focus">{drill.focus}</p>
        <div className="darts-fieldset">
          <div className="darts-keypad-heading"><span>Mnożnik</span><span>Rzut zapisuje się od razu</span></div>
          <div className="darts-segments">
            {multipliers.map((value) => <button key={value} type="button" className="darts-button"
              aria-pressed={multiplier === value} onClick={() => setMultiplier(value)}
              disabled={saving || complete}>{value === 1 ? 'Single' : value === 2 ? 'Double' : 'Triple'}</button>)}
          </div>
        </div>
        <div className="darts-pad darts-training-pad" role="group" aria-label="Wybierz pole trafionej lotki">
          {DART_FIELDS.map((field) => {
            const dart: Dart = { field, multiplier };
            const selectedTarget = targetFields.includes(field);
            return <button key={field} type="button" className={`darts-button${field === 25 ? ' darts-bull' : ''}`}
              data-color={dartColor(dart)} data-target={selectedTarget}
              disabled={saving || complete || (field === 25 && multiplier === 3)}
              aria-label={`${dartLabel(dart)}${selectedTarget ? ', cel treningu' : ''}`}
              onClick={() => addDart(field)}>{field === 25 && multiplier === 2 ? 'Bull (50)' : field}</button>;
          })}
          <button type="button" className="darts-button darts-miss" onClick={() => addDart(0)} disabled={saving || complete}>Pudło (0)</button>
        </div>
        {error && <p className="darts-error" role="alert">{error}</p>}
        <div className="darts-training-controls">
          <button type="button" className="darts-button" onClick={undo} disabled={saving || !session.throws.length}>Cofnij ostatnią lotkę</button>
          <button type="button" className="darts-button darts-primary" onClick={finishEarly} disabled={saving || !session.throws.length}>
            {saving ? 'Zapisuję…' : complete ? 'Zapisz wynik' : 'Zakończ próbę'}
          </button>
        </div>
      </>}
    </section>
  );
}
