import { useEffect, useState } from 'react';
import { api } from '../api';
import { WeightChart } from './WeightChart';
import type { ProfileSummary } from '../types';
import { formatDate, formatDuration, toIso } from '../utils';

type Props = {
  summary: ProfileSummary;
  authEnabled: boolean;
  onSaved: () => Promise<void>;
  onNotice: (message: string, error?: boolean) => void;
  onLogout: () => void;
};

export function ProfileView({ summary, authEnabled, onSaved, onNotice, onLogout }: Props) {
  const [height, setHeight] = useState(summary.height_cm?.toString() ?? '');
  const [weight, setWeight] = useState('');
  const [deletingWeightDate, setDeletingWeightDate] = useState<string | null>(null);

  useEffect(() => {
    setHeight(summary.height_cm?.toString() ?? '');
  }, [summary.profile.id, summary.height_cm]);

  async function saveHeight() {
    try {
      await api.saveHeight(Number(height));
      await onSaved();
      onNotice('Wzrost zapisany');
    } catch (error) {
      onNotice(error instanceof Error ? error.message : 'Nie udało się zapisać wzrostu', true);
    }
  }

  async function saveWeight() {
    try {
      await api.saveWeight(toIso(new Date()), Number(weight));
      setWeight('');
      await onSaved();
      onNotice('Pomiar wagi zapisany');
    } catch (error) {
      onNotice(error instanceof Error ? error.message : 'Nie udało się zapisać wagi', true);
    }
  }

  async function deleteWeight(measurementDate: string) {
    if (!window.confirm(`Usunąć pomiar z dnia ${formatDate(measurementDate)}?`)) return;
    setDeletingWeightDate(measurementDate);
    try {
      await api.deleteWeight(measurementDate);
      await onSaved();
      onNotice('Pomiar wagi usunięty');
    } catch (error) {
      onNotice(error instanceof Error ? error.message : 'Nie udało się usunąć pomiaru wagi', true);
    } finally {
      setDeletingWeightDate(null);
    }
  }

  return (
    <main className="profile-page dashboard dashboard-command">
      <section className="dashboard-utility profile-utility" aria-label="Statystyki profilu">
        <div className="dashboard-utility-profile">
          <span className="dashboard-profile-mark" aria-hidden="true">{summary.profile.username.slice(0, 1).toLocaleUpperCase('pl-PL')}</span>
          <span><small>AKTYWNY PROFIL</small><strong>{summary.profile.username}</strong></span>
        </div>
        <div className="dashboard-utility-readiness">
          <span>ZALICZONE DNI</span><strong>{summary.stats.completed_days}</strong>
        </div>
        <div className="dashboard-utility-readiness">
          <span>CZAS AKTYWNOŚCI</span><strong>{formatDuration(summary.stats.active_seconds)}</strong>
        </div>
      </section>

      <section className="dashboard-heading profile-heading">
        <div className="dashboard-section-title"><h2>Moje dane</h2><span>Profil, aktywność i masa ciała.</span></div>
      </section>

      <div className="profile-data-grid">
        <section className="profile-data-card">
          <h3>Wzrost</h3>
          <p>Zapisz wzrost profilu. Możesz go później poprawić.</p>
          <div className="profile-input-row">
            <input className="profile-input" value={height} onChange={(event) => setHeight(event.target.value)} type="number" min="50" max="300" step="0.1" placeholder="np. 178" aria-label="Wzrost w centymetrach" />
            <button className="profile-save" type="button" onClick={() => void saveHeight()}>Zapisz</button>
          </div>
        </section>

        <section className="profile-data-card">
          <h3>Waga</h3>
          <p>Pomiar zostanie zapisany automatycznie z dzisiejszą datą.</p>
          <div className="profile-input-row">
            <input className="profile-input" value={weight} onChange={(event) => setWeight(event.target.value)} type="number" min="1" max="500" step="0.1" placeholder="Waga w kg" aria-label="Waga w kilogramach" />
            <button className="profile-save" type="button" onClick={() => void saveWeight()}>Dodaj</button>
          </div>
          <div className="weight-history">
            {summary.weights.length ? summary.weights.map((entry) => <div className="weight-entry" key={entry.measurement_date}>
              <span>{formatDate(entry.measurement_date)}</span><strong>{entry.weight_kg} kg</strong>
              <button className="weight-delete" type="button" onClick={() => void deleteWeight(entry.measurement_date)} disabled={deletingWeightDate === entry.measurement_date} aria-label={'Usuń pomiar z dnia ' + formatDate(entry.measurement_date)}>Usuń</button>
            </div>) : <div className="empty">Brak zapisanych pomiarów.</div>}
          </div>
        </section>
      </div>

      <section className="profile-data-card weight-chart-card">
        <h3>Historia wagi</h3>
        <p>Zmiana masy ciała w czasie.</p>
        <WeightChart weights={summary.weights} />
      </section>

      {authEnabled && <section className="profile-data-card account-security-card">
        <div><p className="eyebrow">Konto</p><h3>Bezpieczeństwo</h3><p>Logowanie do profilu {summary.profile.username} jest obsługiwane przez Google.</p></div>
        <div className="account-security-actions"><button className="profile-save profile-logout-button" type="button" onClick={onLogout}>Wyloguj</button></div>
      </section>}
    </main>
  );
}
