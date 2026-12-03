import { useRef, useState, type DragEvent, type PointerEvent } from 'react';
import type { DashboardApp } from '../types';
import { DashboardIcon } from './DashboardIcon';

type Props = {
  apps: DashboardApp[];
  onOrderChange: (order: string[]) => void;
  onOpenWorkout: () => void;
  onOpenNotes: () => void;
};

type ViewMode = 'details' | 'icons';

function CardContent({ app, compact }: { app: DashboardApp; compact: boolean }) {
  if (compact) {
    return <span className="app-icon-only" title={app.name}><span className="app-card-icon"><DashboardIcon name={app.icon} /></span></span>;
  }
  return (
    <>
      <div className="app-card-top">
        <span className="app-card-icon" aria-hidden="true"><DashboardIcon name={app.icon} /></span>
        <span className={`app-card-status${app.enabled ? ' ready' : ''}`}>{app.status}</span>
      </div>
      <div className="app-card-copy">
        <p className="app-card-dev">{app.id}</p>
        <h2>{app.name}</h2>
        <p>{app.description}</p>
      </div>
      <span className="app-card-arrow" aria-hidden="true">{app.enabled ? '→' : '···'}</span>
    </>
  );
}

function moveItem(order: string[], sourceId: string, targetId: string) {
  const next = [...order];
  const sourceIndex = next.indexOf(sourceId);
  const targetIndex = next.indexOf(targetId);
  if (sourceIndex < 0 || targetIndex < 0 || sourceIndex === targetIndex) return next;
  next.splice(sourceIndex, 1);
  next.splice(targetIndex, 0, sourceId);
  return next;
}

export function CustomizableDashboardView({ apps, onOrderChange, onOpenWorkout, onOpenNotes }: Props) {
  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    try {
      return window.localStorage.getItem('centrum-dashboard-view') === 'icons' ? 'icons' : 'details';
    } catch {
      return 'details';
    }
  });
  const [isEditing, setIsEditing] = useState(false);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const draggedIdRef = useRef<string | null>(null);
  const pointerTargetRef = useRef<string | null>(null);

  const order = apps.map((app) => app.id);

  function changeViewMode(mode: ViewMode) {
    setViewMode(mode);
    if (mode === 'details') setIsEditing(false);
    try {
      window.localStorage.setItem('centrum-dashboard-view', mode);
    } catch {
      // Local storage can be unavailable in private browsing; the view still works for this session.
    }
  }

  function clearDrag() {
    draggedIdRef.current = null;
    pointerTargetRef.current = null;
    setDraggedId(null);
    setDropTargetId(null);
  }

  function finishMove(sourceId: string | null, targetId: string | null) {
    if (sourceId && targetId && sourceId !== targetId) onOrderChange(moveItem(order, sourceId, targetId));
    clearDrag();
  }

  function handleDragStart(event: DragEvent<HTMLElement>, appId: string) {
    draggedIdRef.current = appId;
    setDraggedId(appId);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', appId);
  }

  function handleDragOver(event: DragEvent<HTMLElement>, appId: string) {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    setDropTargetId(appId);
  }

  function handleDrop(event: DragEvent<HTMLElement>, appId: string) {
    event.preventDefault();
    finishMove(draggedIdRef.current ?? event.dataTransfer.getData('text/plain'), appId);
  }

  function handlePointerDown(event: PointerEvent<HTMLButtonElement>, appId: string) {
    if (event.pointerType === 'mouse') return;
    event.preventDefault();
    draggedIdRef.current = appId;
    pointerTargetRef.current = appId;
    setDraggedId(appId);
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function handlePointerMove(event: PointerEvent<HTMLButtonElement>) {
    if (!draggedIdRef.current || event.pointerType === 'mouse') return;
    const target = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-dashboard-app-id]') as HTMLElement | null;
    const targetId = target?.dataset.dashboardAppId ?? null;
    if (targetId) {
      pointerTargetRef.current = targetId;
      setDropTargetId(targetId);
    }
  }

  function handlePointerUp(event: PointerEvent<HTMLButtonElement>) {
    if (event.pointerType === 'mouse') return;
    finishMove(draggedIdRef.current, pointerTargetRef.current);
  }

  function moveBy(appId: string, direction: -1 | 1) {
    const index = order.indexOf(appId);
    const targetIndex = index + direction;
    if (index < 0 || targetIndex < 0 || targetIndex >= order.length) return;
    const next = [...order];
    [next[index], next[targetIndex]] = [next[targetIndex], next[index]];
    onOrderChange(next);
  }

  function openApp(app: DashboardApp) {
    if (app.id === 'workouts') onOpenWorkout();
    if (app.id === 'notes') onOpenNotes();
  }

  return (
    <main className="dashboard">
      <section className="dashboard-heading">
        <div><p className="eyebrow">Centrum pod ręką</p><h2>Wybierz podaplikację.</h2></div>
        <div className="dashboard-heading-actions">
          {viewMode === 'icons' && <button className={`dashboard-edit-button${isEditing ? ' active' : ''}`} type="button" aria-label={isEditing ? 'Zakończ edycję układu' : 'Edytuj układ'} title={isEditing ? 'Zakończ edycję układu' : 'Edytuj układ'} aria-pressed={isEditing} onClick={() => setIsEditing((current) => !current)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 16-.8 4.8L8 20l10.5-10.5-4-4L4 16Z" /><path d="m13.5 7.5 3 3M5 20l3.5-.5" /></svg></button>}
          <div className="dashboard-view-toggle" role="group" aria-label="Widok aplikacji">
            <button className={viewMode === 'details' ? 'active' : ''} type="button" aria-pressed={viewMode === 'details'} onClick={() => changeViewMode('details')} title="Widok szczegółowy">☷ <span>Szczegóły</span></button>
            <button className={viewMode === 'icons' ? 'active' : ''} type="button" aria-pressed={viewMode === 'icons'} onClick={() => changeViewMode('icons')} title="Widok ikon">▦ <span>Ikony</span></button>
          </div>
        </div>
      </section>
      <div className={`app-grid${viewMode === 'icons' ? ' app-grid-icons' : ''}`}>
        {apps.map((app, index) => <article className={`app-card app-card-${app.color}${app.enabled ? ' active' : ' disabled'}${draggedId === app.id ? ' dragging' : ''}${dropTargetId === app.id ? ' drop-target' : ''}`} data-dashboard-app-id={app.id} draggable={viewMode === 'details' || isEditing} onDragStart={(event) => handleDragStart(event, app.id)} onDragOver={(event) => handleDragOver(event, app.id)} onDrop={(event) => handleDrop(event, app.id)} onDragEnd={clearDrag} key={app.id}>
          {app.enabled ? <button className="app-card-open" type="button" aria-label={viewMode === 'icons' ? app.name : undefined} onClick={() => openApp(app)}><CardContent app={app} compact={viewMode === 'icons'} /></button> : <div className="app-card-open" aria-label={app.name}><CardContent app={app} compact={viewMode === 'icons'} /></div>}
          {(viewMode === 'details' || isEditing) && <div className="app-card-actions" onPointerDown={(event) => event.stopPropagation()}>
            <button type="button" aria-label={`Przenieś ${app.name} wyżej`} disabled={index === 0} onClick={() => moveBy(app.id, -1)}>↑</button>
            <button type="button" aria-label={`Przenieś ${app.name} niżej`} disabled={index === apps.length - 1} onClick={() => moveBy(app.id, 1)}>↓</button>
            <button className="app-card-drag-handle" type="button" aria-label={`Przeciągnij ${app.name}`} onPointerDown={(event) => handlePointerDown(event, app.id)} onPointerMove={handlePointerMove} onPointerUp={handlePointerUp} onPointerCancel={clearDrag}>↕</button>
          </div>}
        </article>)}
      </div>
    </main>
  );
}
