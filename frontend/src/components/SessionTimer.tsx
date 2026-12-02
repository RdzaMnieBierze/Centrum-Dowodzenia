import { useEffect, useRef, useState } from 'react';
import type { WorkoutSession } from '../types';
import { formatDuration, isFutureDate } from '../utils';

type Props = {
  date: string;
  initialSession: WorkoutSession;
  onSave: (activeSeconds: number, breakSeconds: number) => Promise<void>;
};

export function SessionTimer({ date, initialSession, onSave }: Props) {
  const [activeSeconds, setActiveSeconds] = useState(initialSession.active_seconds);
  const [breakSeconds, setBreakSeconds] = useState(initialSession.break_seconds);
  const [mode, setMode] = useState<'stopped' | 'paused' | 'active' | 'break'>('stopped');
  const lastSaved = useRef(0);
  const running = mode === 'active' || mode === 'break';
  const future = isFutureDate(date);

  useEffect(() => {
    setActiveSeconds(initialSession.active_seconds);
    setBreakSeconds(initialSession.break_seconds);
    setMode(initialSession.active_seconds || initialSession.break_seconds ? 'paused' : 'stopped');
  }, [date, initialSession.active_seconds, initialSession.break_seconds]);

  useEffect(() => {
    if (!running) return undefined;
    const timer = window.setInterval(() => {
      if (mode === 'break') setBreakSeconds((value) => value + 1);
      else setActiveSeconds((value) => value + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [mode, running]);

  useEffect(() => {
    if (!running || activeSeconds + breakSeconds === 0) return;
    const now = Date.now();
    if (now - lastSaved.current < 5000) return;
    lastSaved.current = now;
    void onSave(activeSeconds, breakSeconds);
  }, [activeSeconds, breakSeconds, onSave, running]);

  async function pause() {
    setMode('paused');
    await onSave(activeSeconds, breakSeconds);
  }

  async function stop() {
    setMode('stopped');
    await onSave(activeSeconds, breakSeconds);
  }

  function toggleBreak() {
    if (!running) return;
    setMode((value) => value === 'break' ? 'active' : 'break');
  }

  return (
    <section className="session-card">
      <div className="session-header"><h3>Czas całego treningu</h3><span className="session-status">{future ? 'Przyszła data' : mode === 'active' ? 'Trening trwa' : mode === 'break' ? 'Przerwa' : mode === 'paused' ? 'Wstrzymany' : 'Gotowy'}</span></div>
      <div className="session-time">{formatDuration(activeSeconds)}</div>
      <div className="session-actions">
        <button className="session-button primary" type="button" disabled={future} onClick={() => running ? void pause() : setMode('active')}>{running ? 'Wstrzymaj' : mode === 'stopped' ? 'Start' : 'Wznów'}</button>
        <button className="session-button" type="button" disabled={future || !running} onClick={toggleBreak}>{mode === 'break' ? 'Wznów' : 'Przerwa'}</button>
        <button className="session-button" type="button" disabled={future || (!running && activeSeconds + breakSeconds === 0)} onClick={() => void stop()}>Zakończ</button>
      </div>
      <div className="session-meta"><span>Aktywność <strong>{formatDuration(activeSeconds)}</strong></span><span>Przerwy <strong>{formatDuration(breakSeconds)}</strong></span></div>
    </section>
  );
}
