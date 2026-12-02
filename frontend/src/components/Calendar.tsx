import type { CalendarDay } from '../types';
import { toIso } from '../utils';

type Props = {
  month: Date;
  selectedDate: string;
  days: CalendarDay[];
  onMonthChange: (offset: number) => void;
  onSelectDate: (date: string) => void;
};

export function Calendar({ month, selectedDate, days, onMonthChange, onSelectDate }: Props) {
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const firstWeekday = (new Date(year, monthIndex, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const today = toIso(new Date());
  const entries = new Map(days.map((day) => [day.date, day]));
  const label = new Intl.DateTimeFormat('pl-PL', { month: 'long', year: 'numeric' }).format(month);

  return (
    <section className="panel calendar-panel">
      <div className="panel-heading">
        <h2>{label.charAt(0).toUpperCase() + label.slice(1)}</h2>
        <div className="month-nav">
          <button className="icon-button" type="button" aria-label="Poprzedni miesiąc" onClick={() => onMonthChange(-1)}><span className="chevron left" /></button>
          <button className="icon-button" type="button" aria-label="Następny miesiąc" onClick={() => onMonthChange(1)}><span className="chevron right" /></button>
        </div>
      </div>
      <div className="weekdays">{['Pn', 'Wt', 'Śr', 'Cz', 'Pt', 'So', 'Nd'].map((day) => <span key={day}>{day}</span>)}</div>
      <div className="calendar-grid">
        {Array.from({ length: firstWeekday }, (_, index) => <span className="day empty" key={`empty-${index}`} />)}
        {Array.from({ length: daysInMonth }, (_, index) => {
          const date = toIso(new Date(year, monthIndex, index + 1));
          const entry = entries.get(date);
          return (
            <button
              className={`day${date === selectedDate ? ' selected' : ''}${date === today ? ' today' : ''}`}
              type="button"
              key={date}
              onClick={() => onSelectDate(date)}
            >
              <span className="day-number">{index + 1}</span>
              <span className="day-mark">{entry?.completed ? '✓' : entry?.set_count || ''}</span>
            </button>
          );
        })}
      </div>
      <div className="calendar-legend"><span className="legend-item"><span className="legend-dot" /> trening</span><span className="legend-item"><span className="legend-ring" /> wybrany dzień</span></div>
    </section>
  );
}
