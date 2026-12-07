import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../api';
import type { EntityId, NoteAccessScope, NoteBoard, NoteColor, NotesOverview, StickyNote } from '../types';

type Props = {
  profileId: EntityId;
  profileUsername: string;
  onNotice: (message: string, error?: boolean) => void;
  refreshToken?: number;
};

const colors: Array<{ key: NoteColor; label: string }> = [
  { key: 'sun', label: 'Słońce' },
  { key: 'peach', label: 'Brzoskwinia' },
  { key: 'coral', label: 'Koral' },
  { key: 'rose', label: 'Róż' },
  { key: 'lavender', label: 'Lawenda' },
  { key: 'violet', label: 'Fiolet' },
  { key: 'sky', label: 'Niebo' },
  { key: 'mint', label: 'Mięta' },
  { key: 'lime', label: 'Limonka' },
  { key: 'cream', label: 'Krem' },
];

const accessOptions: Array<{ key: NoteAccessScope; label: string }> = [
  { key: 'shared', label: 'Wspólna' },
  { key: 'antek', label: 'Tylko Antek' },
  { key: 'julka', label: 'Tylko Julka' },
];

function accessLabel(scope: NoteAccessScope) {
  return accessOptions.find((option) => option.key === scope)?.label ?? scope;
}

function dueLabel(value: string) {
  return new Intl.DateTimeFormat('pl-PL', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${value}T12:00:00`));
}

function isOverdue(value: string) {
  return value < new Date().toISOString().slice(0, 10);
}

function ColorPicker({ value, onChange }: { value: NoteColor; onChange: (color: NoteColor) => void }) {
  return <div className="notes-color-picker" aria-label="Kolor karteczki">{colors.map((color) => <button className={`note-color-dot ${color.key}${value === color.key ? ' selected' : ''}`} type="button" key={color.key} title={color.label} aria-label={color.label} aria-pressed={value === color.key} onClick={() => onChange(color.key)} />)}</div>;
}

function NoteCard({ note, onSaved, onNotice }: { note: StickyNote; onSaved: () => Promise<void>; onNotice: Props['onNotice'] }) {
  const [editing, setEditing] = useState(false);
  const [content, setContent] = useState(note.content);
  const [color, setColor] = useState<NoteColor>(note.color);
  const [dueDate, setDueDate] = useState(note.due_date ?? '');

  useEffect(() => {
    setContent(note.content);
    setColor(note.color);
    setDueDate(note.due_date ?? '');
  }, [note.content, note.color, note.due_date, note.updated_at]);

  async function save() {
    if (!content.trim()) {
      onNotice('Treść karteczki nie może być pusta', true);
      return;
    }
    try {
      await api.updateStickyNote(note.id, content.trim(), color, dueDate || null);
      await onSaved();
      setEditing(false);
      onNotice('Karteczka zaktualizowana');
    } catch (error) {
      onNotice(error instanceof Error ? error.message : 'Nie udało się zapisać karteczki', true);
    }
  }

  async function remove() {
    if (!window.confirm('Usunąć tę karteczkę?')) return;
    try {
      await api.deleteStickyNote(note.id);
      await onSaved();
      onNotice('Karteczka usunięta');
    } catch (error) {
      onNotice(error instanceof Error ? error.message : 'Nie udało się usunąć karteczki', true);
    }
  }

  return (
    <article className={`sticky-note ${note.color}`}>
      {editing ? <>
        <textarea className="notes-textarea" value={content} onChange={(event) => setContent(event.target.value)} maxLength={2000} autoFocus />
        <ColorPicker value={color} onChange={setColor} />
        <label className="notes-date-field"><span>Termin</span><input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} /></label>
        <div className="sticky-note-actions"><button className="notes-action primary" type="button" onClick={() => void save()}>Zapisz</button><button className="notes-action" type="button" onClick={() => setEditing(false)}>Anuluj</button></div>
      </> : <>
        <p className="sticky-note-content">{note.content}</p>
        {note.due_date && <p className={`sticky-note-due${isOverdue(note.due_date) ? ' overdue' : ''}`}>◷ {isOverdue(note.due_date) ? 'Po terminie · ' : ''}{dueLabel(note.due_date)}</p>}
        <div className="sticky-note-actions"><button className="notes-action" type="button" onClick={() => setEditing(true)}>Edytuj</button><button className="notes-action" type="button" onClick={() => void remove()}>Usuń</button></div>
      </>}
    </article>
  );
}

export function NotesView({ profileId, profileUsername, onNotice, refreshToken = 0 }: Props) {
  const [overview, setOverview] = useState<NotesOverview | null>(null);
  const [selectedBoardId, setSelectedBoardId] = useState<EntityId | null>(null);
  const [boardName, setBoardName] = useState('');
  const [boardAccess, setBoardAccess] = useState<NoteAccessScope>('shared');
  const [noteContent, setNoteContent] = useState('');
  const [noteColor, setNoteColor] = useState<NoteColor>('sun');
  const [noteDueDate, setNoteDueDate] = useState('');
  const normalizedProfileName = profileUsername.toLocaleLowerCase();
  const profileScope = normalizedProfileName === 'antek'
    ? 'antek'
    : normalizedProfileName === 'julka' ? 'julka' : null;
  const availableAccessOptions = accessOptions.filter((option) => option.key === 'shared' || option.key === profileScope);

  useEffect(() => {
    setBoardAccess((current) => availableAccessOptions.some((option) => option.key === current) ? current : 'shared');
  }, [profileScope]);

  async function refresh() {
    const data = await api.notes();
    setOverview(data);
    setSelectedBoardId((currentBoardId) => (
      currentBoardId !== null && data.boards.some((board) => board.id === currentBoardId)
        ? currentBoardId
        : null
    ));
  }

  useEffect(() => {
    void refresh().catch((error) => onNotice(error instanceof Error ? error.message : 'Nie udało się wczytać Karteczek', true));
  }, [onNotice, profileId, refreshToken]);

  const currentBoardId = selectedBoardId ?? overview?.boards[0]?.id ?? null;
  const currentBoard = overview?.boards.find((board) => board.id === currentBoardId) ?? null;

  async function createBoard(event: FormEvent) {
    event.preventDefault();
    if (!boardName.trim()) return;
    try {
      const board = await api.createNoteBoard(boardName.trim(), boardAccess);
      setBoardName('');
      setSelectedBoardId(board.id);
      await refresh();
      onNotice('Tablica utworzona');
    } catch (error) {
      onNotice(error instanceof Error ? error.message : 'Nie udało się utworzyć tablicy', true);
    }
  }

  async function deleteBoard(board: NoteBoard) {
    if (!window.confirm(`Usunąć tablicę „${board.name}” razem z karteczkami?`)) return;
    try {
      await api.deleteNoteBoard(board.id);
      if (selectedBoardId === board.id) setSelectedBoardId(null);
      await refresh();
      onNotice('Tablica usunięta');
    } catch (error) {
      onNotice(error instanceof Error ? error.message : 'Nie udało się usunąć tablicy', true);
    }
  }

  async function createNote(event: FormEvent) {
    event.preventDefault();
    if (!currentBoardId || !noteContent.trim()) {
      onNotice('Wybierz tablicę i wpisz treść karteczki', true);
      return;
    }
    try {
      await api.createStickyNote(currentBoardId, noteContent.trim(), noteColor, noteDueDate || null);
      setNoteContent('');
      setNoteDueDate('');
      await refresh();
      onNotice('Karteczka przyklejona');
    } catch (error) {
      onNotice(error instanceof Error ? error.message : 'Nie udało się dodać karteczki', true);
    }
  }

  if (!overview) return <div className="loading-screen section-loading">Ładowanie Karteczek…</div>;

  return (
    <main className="notes-view">
      <section className="notes-layout">
        <aside className="panel notes-sidebar">
          <div className="notes-section-heading"><div><p className="eyebrow">Kategorie</p><h2>Tablice</h2></div><span className="notes-count">{overview.boards.length}</span></div>
          <form className="notes-board-form" onSubmit={(event) => void createBoard(event)}><input className="notes-input" value={boardName} onChange={(event) => setBoardName(event.target.value)} placeholder="Nazwa tablicy" maxLength={80} /><select className="notes-input" value={boardAccess} onChange={(event) => setBoardAccess(event.target.value as NoteAccessScope)} aria-label="Dostęp do tablicy">{availableAccessOptions.map((option) => <option value={option.key} key={option.key}>{option.label}</option>)}</select><button className="notes-primary-button" type="submit">Dodaj tablicę</button></form>
          <div className="notes-board-list">{overview.boards.length ? overview.boards.map((board) => <div className={`notes-board-row${board.id === currentBoardId ? ' selected' : ''}`} key={board.id}><button className="notes-board-button" type="button" onClick={() => setSelectedBoardId(board.id)}><strong>{board.name}</strong><small>{accessLabel(board.access_scope)} · {board.notes.length} {board.notes.length === 1 ? 'karteczka' : 'karteczek'}</small></button><button className="notes-delete-button" type="button" aria-label={`Usuń tablicę ${board.name}`} onClick={() => void deleteBoard(board)}>×</button></div>) : <div className="empty">Nie masz jeszcze tablic. Utwórz pierwszą powyżej.</div>}</div>
        </aside>

        <section className="panel notes-main">
          {currentBoard ? <>
            <div className="notes-main-heading"><div><p className="eyebrow">{accessLabel(currentBoard.access_scope)}</p><h2>{currentBoard.name}</h2></div><span className="notes-count">{currentBoard.notes.length}</span></div>
            <form className="notes-create-form" onSubmit={(event) => void createNote(event)}><textarea className="notes-textarea" value={noteContent} onChange={(event) => setNoteContent(event.target.value)} placeholder="Przyklej nową karteczkę…" maxLength={2000} /><div className="notes-create-controls"><ColorPicker value={noteColor} onChange={setNoteColor} /><label className="notes-date-field"><span>Termin opcjonalny</span><input type="date" value={noteDueDate} onChange={(event) => setNoteDueDate(event.target.value)} /></label><button className="notes-primary-button" type="submit">Przyklej</button></div></form>
            <div className="sticky-note-grid">{currentBoard.notes.length ? currentBoard.notes.map((note) => <NoteCard key={note.id} note={note} onSaved={refresh} onNotice={onNotice} />) : <div className="empty notes-empty">Ta tablica jest pusta. Napisz pierwszą karteczkę powyżej.</div>}</div>
          </> : <div className="empty notes-empty">Wybierz tablicę albo utwórz pierwszą, żeby zacząć.</div>}
        </section>
      </section>
    </main>
  );
}
